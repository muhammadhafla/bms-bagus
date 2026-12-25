'use client';

import React, { useMemo } from 'react';
import { IconAlertTriangle, IconCheck, IconX } from '@tabler/icons-react';
import { Button, ResponsivePanel, TextInput, useConfirm } from '@/components/ui';
import { PengeluaranGudang } from '@/types/warehouse';
import { formatCurrency, formatDateWIB } from '@/lib/utils';
import {
  QUICK_REJECT_REASONS,
  renderOutboundStatusBadge,
  renderOutboundTipeBadge,
} from './OutboundStatusBadge';

export interface OutboundDetailPanelProps {
  doc: PengeluaranGudang | null;
  onClose: () => void;
  canApprove: boolean;
  currentStockMap: Record<string, number> | null;
  isCurrentStockLoading: boolean;
  showRejectInput: boolean;
  setShowRejectInput: (show: boolean) => void;
  rejectNote: string;
  setRejectNote: (note: string) => void;
  rejectError: string | null;
  setRejectError: (err: string | null) => void;
  onApprove: (docId: string) => Promise<void> | void;
  onReject: (payload: { docId: string; note: string }) => Promise<void> | void;
  isApproveLoading: boolean;
  isRejectLoading: boolean;
}

export default function OutboundDetailPanel({
  doc,
  onClose,
  canApprove,
  currentStockMap,
  isCurrentStockLoading,
  showRejectInput,
  setShowRejectInput,
  rejectNote,
  setRejectNote,
  rejectError,
  setRejectError,
  onApprove,
  onReject,
  isApproveLoading,
  isRejectLoading,
}: OutboundDetailPanelProps) {
  const confirm = useConfirm();

  const items = useMemo(() => doc?.items || [], [doc?.items]);

  const { totalQty, totalNominal } = useMemo(() => {
    return items.reduce(
      (acc, it) => {
        const qty = Number(it.qty || 0);
        const hpp = Number(it.harga_pokok || 0);
        acc.totalQty += qty;
        acc.totalNominal += qty * hpp;
        return acc;
      },
      { totalQty: 0, totalNominal: 0 },
    );
  }, [items]);

  const insufficientStockItems = useMemo(() => {
    if (!doc || doc.status !== 'DRAFT' || !currentStockMap) return [];
    return items.filter((it) => {
      const current = currentStockMap[it.inventory_id];
      return current !== undefined && current < it.qty;
    });
  }, [doc, currentStockMap, items]);

  if (!doc) return null;

  const hasInsufficientStock = insufficientStockItems.length > 0;
  const isBusy = isApproveLoading || isRejectLoading;

  const handleConfirmReject = async () => {
    const trimmed = rejectNote.trim();
    if (!trimmed) {
      setRejectError('Alasan penolakan wajib diisi sebelum menolak pengajuan.');
      return;
    }
    setRejectError(null);
    await onReject({ docId: doc.id, note: trimmed });
  };

  const handleApproveClick = () => {
    if (hasInsufficientStock || isBusy) return;
    void confirm({
      title: 'Setujui & Potong Stok?',
      message: (
        <>
          Dokumen <strong>{doc.nomor_dokumen}</strong> ({items.length} jenis,{' '}
          <strong>{totalQty} unit</strong>, total HPP{' '}
          <strong>{formatCurrency(totalNominal)}</strong>) akan memotong stok gudang secara
          permanen dan mencatat beban di buku besar. Lanjutkan?
        </>
      ),
      confirmLabel: 'Ya, Potong Stok',
      danger: true,
      onConfirm: async () => {
        await onApprove(doc.id);
      },
    });
  };

  const step2Done = doc.status === 'APPROVED' || doc.status === 'REJECTED';
  const isRejected = doc.status === 'REJECTED';

  return (
    <ResponsivePanel
      isOpen={Boolean(doc)}
      onClose={() => {
        if (!isBusy) onClose();
      }}
      title={doc.nomor_dokumen}
      headerExtra={renderOutboundStatusBadge(doc.status)}
      size="xl"
      footer={
        showRejectInput && canApprove ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Button
              size="sm"
              variant="subtle"
              disabled={isBusy}
              onClick={() => {
                setShowRejectInput(false);
                setRejectError(null);
              }}
              className="w-full whitespace-nowrap sm:w-auto"
            >
              Batal Tolak
            </Button>
            <Button
              size="sm"
              variant="danger"
              loading={isRejectLoading}
              disabled={isBusy}
              leftIcon={<IconX size={15} aria-hidden="true" />}
              onClick={() => void handleConfirmReject()}
              className="w-full whitespace-nowrap sm:w-auto"
            >
              Konfirmasi Tolak
            </Button>
          </div>
        ) : (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Button
              size="sm"
              variant="subtle"
              disabled={isBusy}
              onClick={onClose}
              className="w-full whitespace-nowrap sm:w-auto"
            >
              Tutup
            </Button>

            {canApprove && (
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <Button
                  size="sm"
                  variant="danger"
                  disabled={isBusy}
                  onClick={() => {
                    setShowRejectInput(true);
                    setRejectError(null);
                  }}
                  className="whitespace-nowrap"
                >
                  Tolak
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<IconCheck size={16} aria-hidden="true" />}
                  disabled={isBusy || isCurrentStockLoading || hasInsufficientStock}
                  loading={isApproveLoading}
                  onClick={handleApproveClick}
                  className="whitespace-nowrap"
                >
                  Setujui &amp; Potong Stok
                </Button>
              </div>
            )}
          </div>
        )
      }
    >
      <div className="space-y-4 text-xs">
        {/* 3-Step Status Timeline */}
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-neutral-200/60 bg-neutral-100/70 p-3 dark:border-neutral-800/70 dark:bg-neutral-900/70">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
              1
            </div>
            <span className="mt-1 font-semibold text-neutral-900 dark:text-white">
              Diajukan
            </span>
            <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
              {formatDateWIB(doc.tanggal, { day: 'numeric', month: 'short' })}
            </span>
          </div>

          <div className="flex flex-col items-center text-center">
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                step2Done
                  ? isRejected
                    ? 'bg-rose-600 text-white'
                    : 'bg-emerald-600 text-white'
                  : 'bg-amber-500 text-white'
              }`}
            >
              2
            </div>
            <span className="mt-1 font-semibold text-neutral-900 dark:text-white">
              Ditinjau
            </span>
            <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
              {step2Done ? (isRejected ? 'Ditolak' : 'Disetujui') : 'Menunggu'}
            </span>
          </div>

          <div className="flex flex-col items-center text-center">
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                doc.status === 'APPROVED'
                  ? 'bg-emerald-600 text-white'
                  : isRejected
                    ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                    : 'bg-neutral-200 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
              }`}
            >
              3
            </div>
            <span className="mt-1 font-semibold text-neutral-900 dark:text-white">
              {isRejected ? 'Ditutup' : 'Selesai'}
            </span>
            <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
              {doc.status === 'APPROVED'
                ? 'Stok dipotong'
                : isRejected
                  ? 'Stok tidak berubah'
                  : 'Menunggu ACC'}
            </span>
          </div>
        </div>

        {/* Pre-flight stale stock warning for DRAFT */}
        {doc.status === 'DRAFT' && hasInsufficientStock && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/30 dark:text-rose-300"
          >
            <IconAlertTriangle
              size={18}
              className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-bold">Stok Gudang Saat Ini Tidak Mencukupi</p>
              <p className="text-[11px]">
                Persetujuan dinonaktifkan untuk mencegah error pemotongan stok. Tolak pengajuan
                ini agar staf dapat menyesuaikan jumlah barang.
              </p>
              <ul className="list-disc pl-4 text-[11px]">
                {insufficientStockItems.map((it) => (
                  <li key={it.id}>
                    <strong>{it.inventory?.nama_barang}</strong>: diminta {it.qty}{' '}
                    {it.inventory?.unit || 'pcs'}, tersedia sekarang{' '}
                    {currentStockMap?.[it.inventory_id] ?? 0} {it.inventory?.unit || 'pcs'}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Metadata Grid */}
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-neutral-100 bg-neutral-50 p-3.5 sm:grid-cols-3 dark:border-neutral-800 dark:bg-neutral-900/60">
          <div>
            <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
              Gudang Sumber
            </span>
            <span className="font-semibold text-neutral-900 dark:text-white">
              {doc.gudang?.nama || '-'} {doc.gudang?.kode_gudang ? `(${doc.gudang.kode_gudang})` : ''}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
              Kategori
            </span>
            <div className="mt-0.5">{renderOutboundTipeBadge(doc.tipe)}</div>
          </div>
          <div>
            <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
              Tanggal Pengajuan
            </span>
            <span className="font-medium text-neutral-800 dark:text-neutral-200">
              {formatDateWIB(doc.tanggal, { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
              Diajukan Oleh
            </span>
            <span className="font-semibold text-neutral-800 dark:text-neutral-200">
              {doc.created_by_profile?.nama || 'Pengguna'}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
              Diverifikasi Oleh
            </span>
            <span className="text-neutral-800 dark:text-neutral-200">
              {doc.approved_by_profile?.nama
                ? `${doc.approved_by_profile.nama}${
                    doc.approved_at
                      ? ` (${formatDateWIB(doc.approved_at, { day: 'numeric', month: 'short' })})`
                      : ''
                  }`
                : '-'}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
              Total Nilai HPP
            </span>
            <span className="font-mono font-bold text-rose-700 tabular-nums dark:text-rose-400">
              {formatCurrency(totalNominal)}
            </span>
          </div>
        </div>

        {/* Submission Note */}
        {doc.catatan && (
          <div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
            <span className="mb-1 block text-[11px] font-semibold text-neutral-500 uppercase dark:text-neutral-400">
              Catatan Pengajuan
            </span>
            <p className="text-neutral-700 dark:text-neutral-300">{doc.catatan}</p>
          </div>
        )}

        {/* Rejection Note */}
        {doc.rejected_note && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/30 dark:text-rose-300">
            <span className="mb-1 block text-[11px] font-bold uppercase">
              Catatan Penolakan
            </span>
            <p>{doc.rejected_note}</p>
          </div>
        )}

        {/* Desktop Table */}
        <div className="hidden overflow-hidden rounded-xl border border-neutral-200 sm:block dark:border-neutral-800">
          <table className="w-full">
            <thead className="bg-neutral-100/80 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
              <tr>
                <th className="px-3 py-2.5 text-left font-semibold">Barang</th>
                <th className="px-3 py-2.5 text-center font-semibold">Qty</th>
                <th className="px-3 py-2.5 text-right font-semibold">HPP Satuan</th>
                <th className="px-3 py-2.5 text-right font-semibold">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {items.map((item) => {
                const unit = item.inventory?.unit || 'pcs';
                const currentStok =
                  doc.status === 'DRAFT' && currentStockMap
                    ? currentStockMap[item.inventory_id]
                    : undefined;
                const isShort = currentStok !== undefined && currentStok < item.qty;

                return (
                  <tr
                    key={item.id}
                    className={isShort ? 'bg-rose-50/50 dark:bg-rose-950/20' : ''}
                  >
                    <td className="px-3 py-2.5">
                      <span className="block font-semibold text-neutral-900 dark:text-white">
                        {item.inventory?.nama_barang || 'Barang tidak ditemukan'}
                      </span>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                        <span className="font-mono">{item.inventory?.kode_barcode || '-'}</span>
                        {currentStok !== undefined && (
                          <span
                            className={`font-semibold ${
                              isShort
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            · Stok kini: {currentStok} {unit}
                          </span>
                        )}
                      </div>
                      {item.alasan && (
                        <p className="mt-1 text-[11px] text-neutral-600 italic dark:text-neutral-400">
                          Alasan: {item.alasan}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center font-bold whitespace-nowrap tabular-nums text-neutral-900 dark:text-white">
                      {item.qty} {unit}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums text-neutral-700 dark:text-neutral-300">
                      {formatCurrency(item.harga_pokok || 0)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold whitespace-nowrap tabular-nums text-neutral-900 dark:text-white">
                      {formatCurrency(item.qty * (item.harga_pokok || 0))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t border-neutral-200 bg-neutral-50 font-bold dark:border-neutral-700 dark:bg-neutral-900">
              <tr>
                <td className="px-3 py-2.5 text-neutral-700 dark:text-neutral-300">
                  Total ({items.length} jenis)
                </td>
                <td className="px-3 py-2.5 text-center tabular-nums text-neutral-900 dark:text-white">
                  {totalQty} unit
                </td>
                <td className="px-3 py-2.5 text-right text-neutral-500 dark:text-neutral-400">
                  —
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                  {formatCurrency(totalNominal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Mobile Item Cards */}
        <div className="space-y-2 sm:hidden">
          {items.map((item) => {
            const unit = item.inventory?.unit || 'pcs';
            const currentStok =
              doc.status === 'DRAFT' && currentStockMap
                ? currentStockMap[item.inventory_id]
                : undefined;
            const isShort = currentStok !== undefined && currentStok < item.qty;

            return (
              <div
                key={item.id}
                className={`rounded-xl border p-3 ${
                  isShort
                    ? 'border-rose-200 bg-rose-50/40 dark:border-rose-800/60 dark:bg-rose-950/20'
                    : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'
                }`}
              >
                <p className="font-semibold text-neutral-900 dark:text-white">
                  {item.inventory?.nama_barang || 'Barang tidak ditemukan'}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                  {item.inventory?.kode_barcode || '-'}
                  {currentStok !== undefined && (
                    <span
                      className={`ml-2 font-sans font-semibold ${
                        isShort
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      Stok kini: {currentStok} {unit}
                    </span>
                  )}
                </p>
                {item.alasan && (
                  <p className="mt-1 text-[11px] text-neutral-600 italic dark:text-neutral-400">
                    Alasan: {item.alasan}
                  </p>
                )}
                <div className="mt-2 flex items-center justify-between border-t border-neutral-100 pt-2 tabular-nums dark:border-neutral-800">
                  <span className="font-bold text-neutral-900 dark:text-white">
                    {item.qty} {unit} × {formatCurrency(item.harga_pokok || 0)}
                  </span>
                  <span className="font-mono font-bold text-neutral-900 dark:text-white">
                    {formatCurrency(item.qty * (item.harga_pokok || 0))}
                  </span>
                </div>
              </div>
            );
          })}

          <div className="flex items-center justify-between rounded-xl border border-neutral-200 bg-neutral-50 p-3 font-bold tabular-nums dark:border-neutral-800 dark:bg-neutral-900">
            <span className="text-neutral-700 dark:text-neutral-300">
              Total ({items.length} jenis · {totalQty} unit)
            </span>
            <span className="font-mono text-rose-700 dark:text-rose-400">
              {formatCurrency(totalNominal)}
            </span>
          </div>
        </div>

        {/* Approved status note */}
        {doc.status === 'APPROVED' && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
            Stok fisik telah dipotong dan beban susut telah dicatat otomatis ke Buku Besar.
          </div>
        )}

        {/* Inline Reject Input with Quick-Reason Chips */}
        {showRejectInput && canApprove && (
          <div className="space-y-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 dark:border-rose-900/60 dark:bg-rose-950/25">
            <p className="text-xs font-bold text-rose-800 dark:text-rose-300">
              Pilih atau tulis alasan penolakan (wajib diisi):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REJECT_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => {
                    setRejectNote(reason);
                    setRejectError(null);
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:outline-none ${
                    rejectNote === reason
                      ? 'border-rose-500 bg-rose-600 text-white'
                      : 'border-rose-200 bg-white text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-neutral-900 dark:text-rose-300 dark:hover:bg-rose-950/60'
                  }`}
                >
                  {reason}
                </button>
              ))}
            </div>
            <TextInput
              label="Alasan Penolakan"
              required
              value={rejectNote}
              onChange={(e) => {
                setRejectNote(e.target.value);
                if (rejectError && e.target.value.trim()) {
                  setRejectError(null);
                }
              }}
              error={rejectError || undefined}
              placeholder="Jelaskan alasan penolakan pengajuan ini..."
            />
          </div>
        )}
      </div>
    </ResponsivePanel>
  );
}
