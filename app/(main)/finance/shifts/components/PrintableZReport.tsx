'use client';

import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { formatCurrency, formatDateTimeWIB } from '@/lib/utils';
import {
  formatShiftDuration,
  getCloseReasonLabel,
  isAutoClosedShift,
  isLegacyShift,
  parseReportSnapshot,
} from '@/lib/utils/shiftReport';
import type {
  ParsedLegacyTutupShift,
  ShiftLedgerTotals,
  ShiftSessionContract,
} from '@/types/domain/pos-contract';

const emptySubscribe = () => () => {};

interface PrintableZReportProps {
  shift: ShiftSessionContract | null;
  legacyParsed: ParsedLegacyTutupShift | null;
  ledgerTotals?: ShiftLedgerTotals | null;
}

/**
 * Dirender melalui portal langsung ke document.body dengan class `hidden print:block`
 * agar hasil window.print() bersih tanpa backdrop SlideOver, scrollbar, atau tabel belakang.
 */
export function PrintableZReport({
  shift,
  legacyParsed,
  ledgerTotals,
}: PrintableZReportProps) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  if (!mounted || !shift) return null;

  const autoClosed = isAutoClosedShift(shift);
  const legacy = isLegacyShift(shift);
  const snapshot = parseReportSnapshot(shift.report_snapshot);

  const expectedCash = shift.expected_cash ?? legacyParsed?.expectedCash ?? null;
  const actualCash = shift.actual_cash ?? legacyParsed?.actualCash ?? null;
  const retainedCash = shift.retained_cash ?? legacyParsed?.retainedCash ?? null;
  const closingCash = shift.closing_cash ?? legacyParsed?.closingCash ?? null;
  const diff =
    shift.cash_difference ??
    (actualCash != null && expectedCash != null ? actualCash - expectedCash : null);

  const startStr = formatDateTimeWIB(shift.start_time, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const endStr = shift.end_time
    ? formatDateTimeWIB(shift.end_time, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Masih Aktif';
  const duration = formatShiftDuration(shift.start_time, shift.end_time);

  const row = (label: string, value: string, bold = false) => (
    <div className={`flex justify-between py-0.5 ${bold ? 'font-bold' : ''}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );

  const netSalesSnapshot =
    shift.total_cash_sales != null || shift.total_non_cash_sales != null
      ? (shift.total_cash_sales || 0) + (shift.total_non_cash_sales || 0)
      : null;

  return createPortal(
    <div className="hidden print:block bg-white text-black font-sans text-xs leading-relaxed p-6 max-w-[148mm] mx-auto">
      <div className="border-b-2 border-black pb-3 mb-3 text-center">
        <h1 className="text-lg font-extrabold tracking-tight uppercase">
          Laporan Tutup Shift (Z-Report)
        </h1>
        {shift.gudang_name && (
          <p className="text-sm font-semibold">{shift.gudang_name}</p>
        )}
        <p className="text-[10px] text-neutral-600">
          Dicetak: {formatDateTimeWIB(new Date().toISOString())}
        </p>
      </div>

      <div className="mb-3 space-y-0.5 border-b border-dashed border-neutral-500 pb-3">
        {row('Kasir', shift.kasir_name || '-')}
        {row('Perangkat / Platform', [shift.device_name, shift.platform].filter(Boolean).join(' · ') || '-')}
        {snapshot?.app_version && row('Versi Aplikasi', snapshot.app_version)}
        {row('Mulai', startStr)}
        {row('Tutup', endStr)}
        {row('Durasi', duration)}
        {row('Status / Alasan', shift.status === 'OPEN' ? 'OPEN' : getCloseReasonLabel(shift.close_reason))}
      </div>

      {legacy && (
        <div className="mb-3 border border-neutral-400 p-2 text-[11px]">
          {legacyParsed
            ? 'Catatan: Shift legacy — angka laci direkonstruksi dari kas_log TUTUP_SHIFT.'
            : 'Catatan: Shift legacy — snapshot tutup kasir tidak tersedia.'}
        </div>
      )}

      {autoClosed && (
        <div className="mb-3 border border-neutral-400 p-2 text-[11px]">
          Shift ditutup otomatis oleh sistem. Uang fisik, selisih, dan sisa laci tidak dihitung.
        </div>
      )}

      <div className="mb-3 border-b border-dashed border-neutral-500 pb-3">
        <p className="mb-1 font-bold uppercase">Arus Kas &amp; Penjualan</p>
        {row('Modal Awal', formatCurrency(shift.opening_cash || 0))}
        {row('Kas Masuk Manual', shift.total_cash_in != null ? formatCurrency(shift.total_cash_in) : '-')}
        {row('Penjualan Tunai', shift.total_cash_sales != null ? formatCurrency(shift.total_cash_sales) : '-')}
        {row('Penjualan Non-Tunai', shift.total_non_cash_sales != null ? formatCurrency(shift.total_non_cash_sales) : '-')}
        {row('Kas Keluar / Tarik', shift.total_cash_out != null ? formatCurrency(shift.total_cash_out) : '-')}
        {row('Retur Tunai', shift.total_returns != null ? formatCurrency(shift.total_returns) : '-')}
        {row('Jumlah Transaksi', shift.total_transactions != null ? String(shift.total_transactions) : '-')}
      </div>

      <div className="mb-3 border-b border-dashed border-neutral-500 pb-3">
        <p className="mb-1 font-bold uppercase">Rekonsiliasi Kas Laci</p>
        {row('Saldo Sistem', expectedCash != null ? formatCurrency(expectedCash) : '-')}
        {row('Uang Fisik', autoClosed ? 'Tdk dihitung' : actualCash != null ? formatCurrency(actualCash) : '-')}
        {row(
          'Selisih',
          autoClosed
            ? '-'
            : diff == null
              ? '-'
              : diff === 0
                ? 'Rp 0 (Pas)'
                : diff > 0
                  ? `+${formatCurrency(diff)}`
                  : `-${formatCurrency(Math.abs(diff))}`,
          true,
        )}
        {row('Setor ke Owner (closing_cash)', closingCash != null ? formatCurrency(closingCash) : '-', true)}
        {row('Sisa Modal Laci', autoClosed ? '-' : retainedCash != null ? formatCurrency(retainedCash) : '-')}
      </div>

      {snapshot && (
        <div className="mb-3 border-b border-dashed border-neutral-500 pb-3">
          <p className="mb-1 font-bold uppercase">Ringkasan Tambahan (Snapshot v{snapshot.schema_version})</p>
          {row('Penjualan Kotor (Item Berbayar)', formatCurrency(snapshot.gross_sales))}
          {row('Total Diskon (non-complimentary)', formatCurrency(snapshot.total_discount))}
          {row('Nilai Complimentary', formatCurrency(snapshot.total_complimentary_value))}
          {row('Poin Member Ditukar', formatCurrency(snapshot.total_member_points_redeemed))}
          {row(
            'Rincian Tx',
            `Cash ${snapshot.counts.cash_tx} · QRIS ${snapshot.counts.qris_tx} · Split ${snapshot.counts.split_tx} · Retur ${snapshot.counts.return_tx}`,
          )}
        </div>
      )}

      {ledgerTotals && (
        <div className="mb-3">
          <p className="mb-1 font-bold uppercase">Rekonsiliasi Buku Besar</p>
          {row(
            'PENJUALAN_SHIFT (Buku Besar)',
            ledgerTotals.penjualanShift.rowCount > 0
              ? formatCurrency(ledgerTotals.penjualanShift.nominal)
              : netSalesSnapshot === 0
                ? 'Rp 0 (Cocok)'
                : 'Belum tercatat',
          )}
          {row(
            'BIAYA_OPERASIONAL (Buku Besar)',
            ledgerTotals.biayaOperasional.rowCount > 0
              ? formatCurrency(ledgerTotals.biayaOperasional.nominal)
              : (shift.total_cash_out || 0) === 0
                ? 'Rp 0 (Cocok)'
                : 'Belum tercatat',
          )}
          {row(
            'RETUR_PENJUALAN (Buku Besar)',
            ledgerTotals.returPenjualan.rowCount > 0
              ? formatCurrency(ledgerTotals.returPenjualan.nominal)
              : (shift.total_returns || 0) === 0
                ? 'Rp 0 (Cocok)'
                : 'Belum tercatat',
          )}
        </div>
      )}

      <p className="mt-4 text-center text-[10px] text-neutral-500">
        ID Shift: {shift.id}
      </p>
    </div>,
    document.body,
  );
}
