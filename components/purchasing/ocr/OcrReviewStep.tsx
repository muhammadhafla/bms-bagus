'use client';

import React, { useMemo, useState } from 'react';
import {
  IconZoomIn,
  IconZoomOut,
  IconRotateClockwise2,
  IconSparkles,
  IconAlertTriangle,
  IconCheck,
  IconHighlight,
  IconPlus,
  IconTrash,
  IconRefresh,
  IconChevronLeft,
  IconChevronRight,
} from '@tabler/icons-react';
import { formatCurrency } from '@/lib/utils';
import {
  validateOcrHighlights,
  validateOcrLineMath,
  validateOcrTotals,
  type OcrConfidence,
  type OcrItemMatchResult,
} from '@/lib/utils/ocr-invoice';
import type { DiscountMode } from '@/lib/utils/pembelian-discount';
import type { InventoryItem } from '@/types/inventory';
import { PriceInput } from '@/components/ui/PriceInput';
import DateInput from '@/components/ui/DateInput';
import SelectInput from '@/components/ui/SelectInput';
import { PercentInput } from '@/components/purchasing/PercentInput';
import type { OcrPhotoEntry } from './OcrUploadStep';

export interface OcrHeaderState {
  tanggal: string;
  applyTanggal: boolean;
  nomorNota: string;
  applyNomorNota: boolean;
  supplierId: string;
  applySupplier: boolean;
  diskonGlobalMode: DiscountMode;
  diskonGlobalValue: number;
  applyDiskonGlobal: boolean;
  totalSupplier: number;
  applyTotalSupplier: boolean;
}

export interface OcrNewItemDraft {
  nama_barang: string;
  harga_jual: number;
  barcode: string;
  kategori: string;
  id_kategori: string | null;
}

export interface OcrReviewRow {
  rowId: string;
  included: boolean;
  page_index: number;
  nama_barang: string;
  raw_text: string;
  satuan_raw: string | null;
  qty: number;
  harga_beli: number;
  is_highlighted: boolean;
  highlight_color: string | null;
  diskon_mode: DiscountMode;
  diskon_value: number;
  subtotal_nota: number | null;
  confidence: OcrConfidence;
  catatan: string | null;
  matchResult: OcrItemMatchResult;
  resolution: 'pending' | 'existing' | 'new';
  selectedInventoryId: string | null;
  newItemDraft: OcrNewItemDraft;
}

interface OcrReviewStepProps {
  photos: OcrPhotoEntry[];
  modelUsed: string | null;
  durationMs: number | null;
  warnings: string[];
  highlightedQtyWritten: number | null;
  highlightDiscountPerUnit: number | null;
  header: OcrHeaderState;
  onHeaderChange: (patch: Partial<OcrHeaderState>) => void;
  rows: OcrReviewRow[];
  onUpdateRow: (rowId: string, patch: Partial<OcrReviewRow>) => void;
  onUpdateRowNewDraft: (rowId: string, patch: Partial<OcrNewItemDraft>) => void;
  onApplyHighlightDiscountAll: (nominalPerUnit: number) => void;
  catalog: InventoryItem[];
  suppliers: Array<{ id: string; nama: string; kontak?: string | null }>;
  categories: Array<{ id: string; nama: string }>;
  isRescanning: boolean;
  onRescanAccurate: () => void;
}

function getConfidenceBadgeClass(confidence: OcrConfidence): string {
  if (confidence === 'high') {
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
  }
  if (confidence === 'low') {
    return 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
  }
  return 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
}

export function OcrReviewStep({
  photos,
  modelUsed,
  durationMs,
  warnings,
  highlightedQtyWritten,
  highlightDiscountPerUnit,
  header,
  onHeaderChange,
  rows,
  onUpdateRow,
  onUpdateRowNewDraft,
  onApplyHighlightDiscountAll,
  catalog,
  suppliers,
  categories,
  isRescanning,
  onRescanAccurate,
}: OcrReviewStepProps) {
  const [activePage, setActivePage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [previewRotation, setPreviewRotation] = useState(0);
  const [bulkHighlightRp, setBulkHighlightRp] = useState<number>(
    highlightDiscountPerUnit && highlightDiscountPerUnit > 0 ? highlightDiscountPerUnit : 500,
  );

  const safePage = Math.min(activePage, Math.max(0, photos.length - 1));
  const currentPhoto = photos[safePage];

  const includedRows = useMemo(() => rows.filter((r) => r.included), [rows]);

  const totalsAudit = useMemo(
    () =>
      validateOcrTotals(
        includedRows,
        header.diskonGlobalMode,
        header.diskonGlobalValue,
        header.totalSupplier > 0 ? header.totalSupplier : null,
      ),
    [includedRows, header.diskonGlobalMode, header.diskonGlobalValue, header.totalSupplier],
  );

  const highlightAudit = useMemo(
    () => validateOcrHighlights(includedRows, highlightedQtyWritten, bulkHighlightRp),
    [includedRows, highlightedQtyWritten, bulkHighlightRp],
  );

  const pendingCount = useMemo(
    () => includedRows.filter((r) => r.resolution === 'pending').length,
    [includedRows],
  );

  const catalogOptions = useMemo(
    () =>
      catalog.map((item) => ({
        value: item.id,
        label: item.nama_barang,
        sublabel: `${item.kode_barcode || 'Tanpa barcode'} · HPP ${formatCurrency(
          Number(item.harga_beli_terakhir || 0),
        )}`,
        badge: item.is_discontinued ? 'Discontinued' : undefined,
      })),
    [catalog],
  );

  const supplierOptions = useMemo(
    () =>
      suppliers.map((s) => ({
        value: s.id,
        label: s.nama + (s.kontak ? ` (${s.kontak})` : ''),
      })),
    [suppliers],
  );

  const categoryOptions = useMemo(
    () => categories.map((c) => ({ value: c.id, label: c.nama })),
    [categories],
  );

  return (
    <div className="animate-fade-in grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* LEFT PANEL: Preview Nota */}
      <div className="flex flex-col gap-3 lg:col-span-5">
        <div className="flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-950">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-white px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setActivePage((p) => Math.max(0, p - 1))}
                aria-label="Halaman sebelumnya"
                className="rounded-lg p-1 text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <IconChevronLeft size={16} />
              </button>
              <span className="px-1 text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                Hal. {safePage + 1}/{Math.max(1, photos.length)}
              </span>
              <button
                type="button"
                disabled={safePage >= photos.length - 1}
                onClick={() => setActivePage((p) => Math.min(photos.length - 1, p + 1))}
                aria-label="Halaman berikutnya"
                className="rounded-lg p-1 text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <IconChevronRight size={16} />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                aria-label="Perkecil preview"
                className="rounded-lg p-1 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <IconZoomOut size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPreviewRotation(0);
                }}
                className="rounded-lg px-1.5 py-0.5 text-[11px] font-semibold text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                aria-label="Perbesar preview"
                className="rounded-lg p-1 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <IconZoomIn size={16} />
              </button>
              <button
                type="button"
                onClick={() => setPreviewRotation((r) => (r + 90) % 360)}
                aria-label="Putar preview 90 derajat"
                className="rounded-lg p-1 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <IconRotateClockwise2 size={16} />
              </button>
            </div>
          </div>

          <div className="custom-scrollbar relative flex h-[340px] items-center justify-center overflow-auto p-3 lg:h-[520px]">
            {currentPhoto ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={currentPhoto.prepared.dataUrl}
                alt={`Preview nota halaman ${safePage + 1}`}
                style={{
                  transform: `scale(${zoom}) rotate(${previewRotation}deg)`,
                  transformOrigin: 'center center',
                }}
                className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-150"
              />
            ) : (
              <span className="text-xs text-neutral-400">Tidak ada preview foto</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-neutral-200 bg-neutral-50/80 px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-800/40">
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {modelUsed && (
              <span>
                Model: <strong className="text-neutral-700 dark:text-neutral-200">{modelUsed}</strong>
              </span>
            )}
            {durationMs != null && <span> · {(durationMs / 1000).toFixed(1)}s</span>}
          </div>
          <button
            type="button"
            disabled={isRescanning}
            onClick={onRescanAccurate}
            className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/60"
          >
            {isRescanning ? (
              <IconRefresh size={14} className="animate-spin" />
            ) : (
              <IconSparkles size={14} />
            )}
            {isRescanning ? 'Memindai Ulang...' : 'Scan Ulang (Mode Teliti)'}
          </button>
        </div>

        {warnings.length > 0 && (
          <div className="space-y-1 rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-bold">Catatan Pembacaan AI:</p>
            <ul className="list-disc space-y-0.5 pl-4">
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* RIGHT PANEL: Editable Review */}
      <div className="space-y-4 lg:col-span-7">
        {/* Header Nota */}
        <div className="space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-800/30">
          <h3 className="text-xs font-bold tracking-wide text-neutral-600 uppercase dark:text-neutral-300">
            Header Nota (Centang &quot;Timpa&quot; untuk Mengisi Keranjang)
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={header.applyTanggal}
                  onChange={(e) => onHeaderChange({ applyTanggal: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-brand-600"
                />
                Timpa Tanggal
              </label>
              <DateInput
                value={header.tanggal}
                onChange={(val) => onHeaderChange({ tanggal: val })}
                inputSize="sm"
              />
            </div>

            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={header.applyNomorNota}
                  onChange={(e) => onHeaderChange({ applyNomorNota: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-brand-600"
                />
                Timpa No. Nota
              </label>
              <input
                type="text"
                value={header.nomorNota}
                onChange={(e) => onHeaderChange({ nomorNota: e.target.value })}
                placeholder="Nomor nota..."
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={header.applySupplier}
                  onChange={(e) => onHeaderChange({ applySupplier: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-brand-600"
                />
                Timpa Supplier
              </label>
              <SelectInput
                value={header.supplierId}
                onChange={(val) => onHeaderChange({ supplierId: val })}
                options={supplierOptions}
                placeholder="-- Pilih Supplier --"
                inputSize="sm"
                searchable
                clearable
                usePortal
              />
            </div>

            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={header.applyTotalSupplier}
                  onChange={(e) => onHeaderChange({ applyTotalSupplier: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-brand-600"
                />
                Timpa Total Tagihan Nota
              </label>
              <PriceInput
                value={header.totalSupplier}
                onChange={(val) => onHeaderChange({ totalSupplier: val })}
                className="w-full rounded-xl border border-neutral-300 bg-white py-1.5 pr-3 text-sm dark:border-neutral-700 dark:bg-neutral-900"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={header.applyDiskonGlobal}
                  onChange={(e) => onHeaderChange({ applyDiskonGlobal: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-brand-600"
                />
                Timpa Diskon Global Nota
              </label>
              <div className="flex items-center gap-2">
                <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-neutral-300 dark:border-neutral-700">
                  <button
                    type="button"
                    onClick={() => onHeaderChange({ diskonGlobalMode: 'rp' })}
                    className={`px-2.5 py-1.5 text-xs font-semibold ${
                      header.diskonGlobalMode === 'rp'
                        ? 'bg-brand-600 text-white'
                        : 'bg-white text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300'
                    }`}
                  >
                    Rp
                  </button>
                  <button
                    type="button"
                    onClick={() => onHeaderChange({ diskonGlobalMode: 'persen' })}
                    className={`px-2.5 py-1.5 text-xs font-semibold ${
                      header.diskonGlobalMode === 'persen'
                        ? 'bg-brand-600 text-white'
                        : 'bg-white text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300'
                    }`}
                  >
                    %
                  </button>
                </div>
                <div className="flex-1">
                  {header.diskonGlobalMode === 'persen' ? (
                    <PercentInput
                      value={header.diskonGlobalValue}
                      onChange={(val) => onHeaderChange({ diskonGlobalValue: val })}
                    />
                  ) : (
                    <PriceInput
                      value={header.diskonGlobalValue}
                      onChange={(val) => onHeaderChange({ diskonGlobalValue: val })}
                      className="w-full rounded-xl border border-neutral-300 bg-white py-1.5 pr-3 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Summary & Highlight Audit */}
        <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-neutral-200 bg-white p-3.5 text-xs sm:grid-cols-3 dark:border-neutral-800 dark:bg-neutral-900">
          <div>
            <span className="text-neutral-500">Subtotal Bruto</span>
            <p className="font-bold tabular-nums text-neutral-900 dark:text-white">
              {formatCurrency(totalsAudit.subtotalBruto)}
            </p>
          </div>
          <div>
            <span className="text-neutral-500">Total Diskon Item</span>
            <p className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              -{formatCurrency(totalsAudit.totalDiskonItem)}
            </p>
          </div>
          <div>
            <span className="text-neutral-500">Diskon Global</span>
            <p className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              -{formatCurrency(totalsAudit.diskonGlobalNominal)}
            </p>
          </div>
          <div>
            <span className="text-neutral-500">Total Sistem</span>
            <p className="text-sm font-extrabold tabular-nums text-brand-600 dark:text-brand-400">
              {formatCurrency(totalsAudit.totalSistem)}
            </p>
          </div>
          <div>
            <span className="text-neutral-500">Total Nota</span>
            <p className="text-sm font-extrabold tabular-nums text-neutral-900 dark:text-white">
              {totalsAudit.totalNota != null ? formatCurrency(totalsAudit.totalNota) : '-'}
            </p>
          </div>
          <div className="flex flex-col justify-center">
            {totalsAudit.isMatch === true && (
              <span className="inline-flex w-fit items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <IconCheck size={13} /> Cocok
              </span>
            )}
            {totalsAudit.isMatch === false && (
              <span className="inline-flex w-fit items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                <IconAlertTriangle size={13} /> Selisih {formatCurrency(totalsAudit.selisih)}
              </span>
            )}
            {totalsAudit.isMatch === null && (
              <span className="text-[11px] text-neutral-400">Total nota belum diisi</span>
            )}
          </div>
        </div>

        {/* Highlight Audit Panel */}
        {(highlightAudit.highlightedCount > 0 || highlightedQtyWritten != null) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="space-y-0.5 text-emerald-900 dark:text-emerald-200">
              <div className="flex items-center gap-1.5 font-bold">
                <IconHighlight size={15} className="text-emerald-600 dark:text-emerald-400" />
                <span>
                  Qty bertanda: {highlightAudit.computedHighlightedQty}
                  {highlightedQtyWritten != null ? ` / Tertulis: ${highlightedQtyWritten}` : ''}
                </span>
                {highlightAudit.isQtyMatch === true && (
                  <span className="rounded bg-emerald-200/80 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                    Cocok
                  </span>
                )}
                {highlightAudit.isQtyMatch === false && (
                  <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                    Cek Qty
                  </span>
                )}
              </div>
              {highlightAudit.expectedDiscountTotal != null && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  Estimasi total diskon stabilo: {formatCurrency(highlightAudit.expectedDiscountTotal)}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="w-28">
                <PriceInput
                  value={bulkHighlightRp}
                  onChange={setBulkHighlightRp}
                  prefix="Rp"
                  className="rounded-lg border border-emerald-300 bg-white py-1 pr-2 text-xs dark:border-emerald-700 dark:bg-neutral-900"
                />
              </div>
              <button
                type="button"
                disabled={highlightAudit.highlightedCount === 0 || bulkHighlightRp <= 0}
                onClick={() => onApplyHighlightDiscountAll(bulkHighlightRp)}
                className="btn-press rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Terapkan diskon Rp {bulkHighlightRp.toLocaleString('id-ID')}/pcs ke semua bertanda
              </button>
            </div>
          </div>
        )}

        {/* Item Rows */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold tracking-wide text-neutral-600 uppercase dark:text-neutral-300">
              Daftar Barang ({includedRows.length} aktif / {rows.length} terbaca)
            </h3>
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <IconAlertTriangle size={12} /> {pendingCount} Perlu Dicocokkan
              </span>
            )}
          </div>

          {rows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700">
              Tidak ada baris barang yang terdeteksi. Coba gunakan{' '}
              <strong>Scan Ulang (Mode Teliti)</strong>.
            </div>
          ) : (
            rows.map((row, idx) => {
              const math = validateOcrLineMath(row);
              const isPending = row.included && row.resolution === 'pending';

              return (
                <div
                  key={row.rowId}
                  className={`space-y-3 rounded-2xl border p-3.5 transition-colors ${
                    !row.included
                      ? 'border-neutral-200 bg-neutral-100/60 opacity-60 dark:border-neutral-800 dark:bg-neutral-900/40'
                      : isPending
                        ? 'border-amber-300 bg-amber-50/30 dark:border-amber-700/70 dark:bg-amber-950/15'
                        : 'border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900'
                  }`}
                >
                  {/* Top meta line */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <input
                        type="checkbox"
                        checked={row.included}
                        onChange={(e) => onUpdateRow(row.rowId, { included: e.target.checked })}
                        aria-label={`Sertakan baris ${idx + 1}`}
                        className="mt-1 h-4 w-4 shrink-0 rounded accent-brand-600"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-neutral-500">#{idx + 1}</span>
                          <span className="truncate text-sm font-bold text-neutral-900 dark:text-white">
                            {row.nama_barang}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${getConfidenceBadgeClass(row.confidence)}`}
                          >
                            {row.confidence}
                          </span>
                          {row.satuan_raw && (
                            <span className="rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                              Satuan: {row.satuan_raw}
                            </span>
                          )}
                          {photos.length > 1 && (
                            <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                              Hal. {row.page_index + 1}
                            </span>
                          )}
                          {isPending && (
                            <span className="rounded-md bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                              Perlu Dicocokkan
                            </span>
                          )}
                          {row.resolution === 'existing' && (
                            <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              Cocok Katalog
                            </span>
                          )}
                          {row.resolution === 'new' && (
                            <span className="rounded-md bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                              + Barang Baru
                            </span>
                          )}
                        </div>
                        {row.raw_text && (
                          <p className="mt-0.5 text-[11px] text-neutral-500 italic dark:text-neutral-400">
                            Tulisan nota: &quot;{row.raw_text}&quot;
                          </p>
                        )}
                        {row.catatan && (
                          <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                            {row.catatan}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Tandai stabilo / diskon"
                        aria-label={`Toggle tanda stabilo baris ${idx + 1}`}
                        onClick={() =>
                          onUpdateRow(row.rowId, { is_highlighted: !row.is_highlighted })
                        }
                        className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                          row.is_highlighted
                            ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-neutral-100 text-neutral-500 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-400'
                        }`}
                      >
                        <IconHighlight size={14} className="inline" /> Stabilo
                      </button>
                      <button
                        type="button"
                        title="Hapus dari daftar"
                        aria-label={`Hapus baris ${idx + 1}`}
                        onClick={() => onUpdateRow(row.rowId, { included: false })}
                        className="rounded-lg p-1 text-neutral-400 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-950/40"
                      >
                        <IconTrash size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Editable numeric fields */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-neutral-500 uppercase">
                        Qty
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={row.qty}
                        onChange={(e) =>
                          onUpdateRow(row.rowId, { qty: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-right text-sm tabular-nums focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-neutral-500 uppercase">
                        Harga Beli
                      </label>
                      <PriceInput
                        value={row.harga_beli}
                        onChange={(val) => onUpdateRow(row.rowId, { harga_beli: val })}
                        className="w-full rounded-lg border border-neutral-300 bg-white py-1.5 pr-2 text-xs dark:border-neutral-700 dark:bg-neutral-950"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-neutral-500 uppercase">
                        Diskon ({row.diskon_mode === 'persen' ? '%' : 'Rp'})
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateRow(row.rowId, {
                              diskon_mode: row.diskon_mode === 'rp' ? 'persen' : 'rp',
                              diskon_value: 0,
                            })
                          }
                          className="shrink-0 rounded-lg border border-neutral-300 bg-neutral-50 px-1.5 py-1.5 text-[10px] font-bold text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                        >
                          {row.diskon_mode === 'persen' ? '%' : 'Rp'}
                        </button>
                        <div className="min-w-0 flex-1">
                          {row.diskon_mode === 'persen' ? (
                            <PercentInput
                              value={row.diskon_value}
                              onChange={(val) => onUpdateRow(row.rowId, { diskon_value: val })}
                            />
                          ) : (
                            <PriceInput
                              value={row.diskon_value}
                              onChange={(val) => onUpdateRow(row.rowId, { diskon_value: val })}
                              prefix=""
                              className="w-full rounded-lg border border-neutral-300 bg-white py-1.5 pr-2 pl-2 text-xs dark:border-neutral-700 dark:bg-neutral-950"
                            />
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col justify-end text-right">
                      <span className="text-[10px] font-semibold text-neutral-500 uppercase">
                        Subtotal Nota
                      </span>
                      <span className="text-xs font-bold tabular-nums text-neutral-900 dark:text-white">
                        {row.subtotal_nota != null ? formatCurrency(row.subtotal_nota) : '-'}
                      </span>
                      {math.status === 'ok' && (
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          Matematika cocok
                        </span>
                      )}
                      {math.status === 'mismatch' && (
                        <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                          Selisih {formatCurrency(math.selisih)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Catalog Matching Section */}
                  {row.included && (
                    <div className="space-y-2 rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-2.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                          Pencocokan Katalog
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateRow(row.rowId, {
                              resolution: 'new',
                              selectedInventoryId: null,
                            })
                          }
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                            row.resolution === 'new'
                              ? 'bg-brand-600 text-white'
                              : 'border border-neutral-300 bg-white text-neutral-700 hover:border-brand-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200'
                          }`}
                        >
                          <IconPlus size={12} /> Barang Baru
                        </button>
                      </div>

                      {row.resolution !== 'new' ? (
                        <>
                          <SelectInput
                            value={row.selectedInventoryId || ''}
                            onChange={(val) =>
                              onUpdateRow(row.rowId, {
                                selectedInventoryId: val || null,
                                resolution: val ? 'existing' : 'pending',
                              })
                            }
                            options={catalogOptions}
                            placeholder="Cari & pilih barang katalog..."
                            inputSize="sm"
                            searchable
                            clearable
                            usePortal
                          />

                          {row.matchResult.candidates.length > 0 && row.resolution !== 'existing' && (
                            <div className="space-y-1">
                              <p className="text-[10px] font-semibold text-neutral-500">
                                Mungkin maksud Anda:
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {row.matchResult.candidates.map((cand) => (
                                  <button
                                    key={cand.item.id}
                                    type="button"
                                    onClick={() =>
                                      onUpdateRow(row.rowId, {
                                        selectedInventoryId: cand.item.id,
                                        resolution: 'existing',
                                      })
                                    }
                                    className="flex flex-col items-start rounded-lg border border-neutral-200 bg-white px-2 py-1 text-left text-[11px] transition-colors hover:border-brand-400 hover:bg-brand-50/50 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:border-brand-600"
                                  >
                                    <span className="font-semibold text-neutral-800 dark:text-neutral-100">
                                      {cand.item.nama_barang}
                                      {cand.isDiscontinued && (
                                        <span className="ml-1 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                          Discontinued
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-[10px] text-neutral-500">
                                      HPP {formatCurrency(Number(cand.item.harga_beli_terakhir || 0))}
                                      {cand.matchReasons.length > 0
                                        ? ` · ${cand.matchReasons.join(', ')}`
                                        : ''}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="space-y-2.5">
                          {row.matchResult.candidates.length > 0 && (
                            <p className="flex items-start gap-1.5 rounded-lg bg-amber-100/80 px-2.5 py-1.5 text-[11px] text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                              <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
                              <span>
                                Peringatan duplikat: ada barang mirip di katalog (
                                <strong>{row.matchResult.candidates[0].item.nama_barang}</strong>).
                                Pastikan memang barang baru sebelum melanjutkan.
                              </span>
                            </p>
                          )}
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <div className="sm:col-span-2">
                              <label className="mb-0.5 block text-[10px] font-semibold text-neutral-500">
                                Nama Barang Baru *
                              </label>
                              <input
                                type="text"
                                value={row.newItemDraft.nama_barang}
                                onChange={(e) =>
                                  onUpdateRowNewDraft(row.rowId, { nama_barang: e.target.value })
                                }
                                className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="mb-0.5 block text-[10px] font-semibold text-neutral-500">
                                Kategori *
                              </label>
                              <SelectInput
                                value={row.newItemDraft.id_kategori || ''}
                                onChange={(val) => {
                                  const cat = categories.find((c) => c.id === val);
                                  onUpdateRowNewDraft(row.rowId, {
                                    id_kategori: cat?.id || null,
                                    kategori: cat?.nama || 'Umum',
                                  });
                                }}
                                options={categoryOptions}
                                placeholder="Pilih kategori..."
                                inputSize="sm"
                                searchable
                                usePortal
                              />
                            </div>
                            <div>
                              <label className="mb-0.5 block text-[10px] font-semibold text-neutral-500">
                                Harga Jual (Default +20%)
                              </label>
                              <PriceInput
                                value={row.newItemDraft.harga_jual}
                                onChange={(val) =>
                                  onUpdateRowNewDraft(row.rowId, { harga_jual: val })
                                }
                                className="w-full rounded-lg border border-neutral-300 bg-white py-1.5 pr-2 text-xs dark:border-neutral-700 dark:bg-neutral-900"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="mb-0.5 block text-[10px] font-semibold text-neutral-500">
                                Barcode (Opsional — kosongkan untuk auto-generate)
                              </label>
                              <input
                                type="text"
                                value={row.newItemDraft.barcode}
                                onChange={(e) =>
                                  onUpdateRowNewDraft(row.rowId, { barcode: e.target.value })
                                }
                                placeholder="Auto-generate jika dikosongkan"
                                className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
