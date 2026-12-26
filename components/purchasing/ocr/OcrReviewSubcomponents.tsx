'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconHighlight,
  IconPlus,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react';
import { formatCurrency } from '@/lib/utils';
import { PriceInput } from '@/components/ui/PriceInput';
import DateInput from '@/components/ui/DateInput';
import SelectInput, { type SelectOption } from '@/components/ui/SelectInput';
import { PercentInput } from '@/components/purchasing/PercentInput';
import type { InventoryItem } from '@/types/inventory';
import type {
  OcrHeaderState,
  OcrNewItemDraft,
  OcrReviewRow,
  OcrValidationErrors,
} from './OcrReviewStep';

interface TotalsAudit {
  subtotalBruto: number;
  totalDiskonItem: number;
  diskonGlobalNominal: number;
  totalSistem: number;
  totalNota: number | null;
  selisih: number;
  isMatch: boolean | null;
}

interface OcrHeaderSummaryEditorProps {
  header: OcrHeaderState;
  onHeaderChange: (patch: Partial<OcrHeaderState>) => void;
  lockTanggal: boolean;
  headerExpanded: boolean;
  onHeaderExpandedChange: (expanded: boolean) => void;
  matchedSupplierLabel: string;
  supplierOptions: SelectOption[];
  totalsAudit: TotalsAudit;
}

export function OcrHeaderSummaryEditor({
  header,
  onHeaderChange,
  lockTanggal,
  headerExpanded,
  onHeaderExpandedChange,
  matchedSupplierLabel,
  supplierOptions,
  totalsAudit,
}: OcrHeaderSummaryEditorProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50/70 dark:border-neutral-800 dark:bg-neutral-800/30">
      <button
        type="button"
        onClick={() => onHeaderExpandedChange(!headerExpanded)}
        aria-expanded={headerExpanded}
        className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-neutral-100/70 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-inset focus-visible:outline-none dark:hover:bg-neutral-800/60"
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={`truncate font-bold ${
              header.supplierId
                ? 'text-neutral-900 dark:text-white'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {matchedSupplierLabel}
          </span>
          {header.nomorNota && (
            <span className="text-neutral-500 dark:text-neutral-400">· {header.nomorNota}</span>
          )}
          {header.tanggal && (
            <span className="text-neutral-500 dark:text-neutral-400">· {header.tanggal}</span>
          )}
          <span className="font-bold tabular-nums text-brand-700 dark:text-brand-400">
            · {formatCurrency(totalsAudit.totalSistem)}
          </span>
          {totalsAudit.isMatch === true && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <IconCheck size={11} /> Cocok
            </span>
          )}
          {totalsAudit.isMatch === false && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              <IconAlertTriangle size={11} /> Selisih {formatCurrency(totalsAudit.selisih)}
            </span>
          )}
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
          Ubah Header
          <IconChevronDown
            size={14}
            className={`transition-transform duration-150 ${headerExpanded ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {headerExpanded && (
        <div className="space-y-3 border-t border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="ocr-header-apply-tanggal"
                className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                  lockTanggal
                    ? 'cursor-not-allowed text-neutral-400 dark:text-neutral-500'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                <input
                  id="ocr-header-apply-tanggal"
                  type="checkbox"
                  disabled={lockTanggal}
                  checked={lockTanggal ? false : header.applyTanggal}
                  onChange={(e) => {
                    if (lockTanggal) return;
                    onHeaderChange({ applyTanggal: e.target.checked });
                  }}
                  className="h-3.5 w-3.5 rounded accent-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
                />
                Timpa Tanggal
                {lockTanggal && (
                  <span className="font-normal text-neutral-400 dark:text-neutral-500">
                    (Terkunci saat revisi)
                  </span>
                )}
              </label>
              <label htmlFor="ocr-header-tanggal" className="sr-only">
                Tanggal Nota
              </label>
              <DateInput
                id="ocr-header-tanggal"
                value={header.tanggal}
                disabled={lockTanggal}
                onChange={(val) => {
                  if (lockTanggal) return;
                  onHeaderChange({
                    tanggal: val,
                    ...(val ? { applyTanggal: true } : {}),
                  });
                }}
                inputSize="sm"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                <input
                  id="ocr-header-apply-nomor"
                  type="checkbox"
                  checked={header.applyNomorNota}
                  onChange={(e) => onHeaderChange({ applyNomorNota: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-brand-600"
                />
                <label htmlFor="ocr-header-nomor">Timpa No. Nota</label>
              </div>
              <input
                id="ocr-header-nomor"
                type="text"
                value={header.nomorNota}
                onChange={(e) =>
                  onHeaderChange({
                    nomorNota: e.target.value,
                    ...(e.target.value.trim() ? { applyNomorNota: true } : {}),
                  })
                }
                placeholder="Nomor nota..."
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-base text-neutral-900 focus:border-brand-500 focus:outline-none sm:text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="ocr-header-apply-supplier"
                className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300"
              >
                <input
                  id="ocr-header-apply-supplier"
                  type="checkbox"
                  checked={header.applySupplier}
                  onChange={(e) => onHeaderChange({ applySupplier: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-brand-600"
                />
                Timpa Supplier
              </label>
              <SelectInput
                ariaLabel="Pilih supplier nota"
                value={header.supplierId}
                onChange={(val) =>
                  onHeaderChange({
                    supplierId: val,
                    applySupplier: Boolean(val),
                  })
                }
                options={supplierOptions}
                placeholder="-- Pilih Supplier --"
                inputSize="sm"
                searchable
                clearable
                usePortal
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                <input
                  id="ocr-header-apply-total"
                  type="checkbox"
                  checked={header.applyTotalSupplier}
                  onChange={(e) => onHeaderChange({ applyTotalSupplier: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-brand-600"
                />
                <label htmlFor="ocr-header-total">Timpa Total Tagihan Nota</label>
              </div>
              <PriceInput
                id="ocr-header-total"
                inputSize="sm"
                value={header.totalSupplier}
                onChange={(val) =>
                  onHeaderChange({
                    totalSupplier: val,
                    ...(val > 0 ? { applyTotalSupplier: true } : {}),
                  })
                }
                className="bg-white dark:bg-neutral-950"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                <input
                  id="ocr-header-apply-diskon"
                  type="checkbox"
                  checked={header.applyDiskonGlobal}
                  onChange={(e) => onHeaderChange({ applyDiskonGlobal: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-brand-600"
                />
                <label htmlFor="ocr-header-diskon">Timpa Diskon Global Nota</label>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-neutral-300 dark:border-neutral-700">
                  <button
                    type="button"
                    aria-pressed={header.diskonGlobalMode === 'rp'}
                    aria-label="Diskon global dalam rupiah"
                    onClick={() => onHeaderChange({ diskonGlobalMode: 'rp' })}
                    className={`min-h-8 px-2.5 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-inset focus-visible:outline-none ${
                      header.diskonGlobalMode === 'rp'
                        ? 'bg-brand-600 text-white'
                        : 'bg-white text-neutral-600 dark:bg-neutral-950 dark:text-neutral-300'
                    }`}
                  >
                    Rp
                  </button>
                  <button
                    type="button"
                    aria-pressed={header.diskonGlobalMode === 'persen'}
                    aria-label="Diskon global dalam persen"
                    onClick={() => onHeaderChange({ diskonGlobalMode: 'persen' })}
                    className={`min-h-8 px-2.5 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-inset focus-visible:outline-none ${
                      header.diskonGlobalMode === 'persen'
                        ? 'bg-brand-600 text-white'
                        : 'bg-white text-neutral-600 dark:bg-neutral-950 dark:text-neutral-300'
                    }`}
                  >
                    %
                  </button>
                </div>
                <div className="flex-1">
                  {header.diskonGlobalMode === 'persen' ? (
                    <PercentInput
                      id="ocr-header-diskon"
                      value={header.diskonGlobalValue}
                      onChange={(val) =>
                        onHeaderChange({
                          diskonGlobalValue: val,
                          ...(val > 0 ? { applyDiskonGlobal: true } : {}),
                        })
                      }
                    />
                  ) : (
                    <PriceInput
                      id="ocr-header-diskon"
                      inputSize="sm"
                      value={header.diskonGlobalValue}
                      onChange={(val) =>
                        onHeaderChange({
                          diskonGlobalValue: val,
                          ...(val > 0 ? { applyDiskonGlobal: true } : {}),
                        })
                      }
                      className="bg-white dark:bg-neutral-950"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-2 text-[11px] tabular-nums text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
            <span>
              Bruto: <strong>{formatCurrency(totalsAudit.subtotalBruto)}</strong>
            </span>
            <span>
              Diskon Item:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">
                -{formatCurrency(totalsAudit.totalDiskonItem)}
              </strong>
            </span>
            <span>
              Diskon Global:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">
                -{formatCurrency(totalsAudit.diskonGlobalNominal)}
              </strong>
            </span>
            <span>
              Total Nota:{' '}
              <strong>
                {totalsAudit.totalNota != null ? formatCurrency(totalsAudit.totalNota) : '-'}
              </strong>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

interface OcrCompactRowProps {
  row: OcrReviewRow;
  originalIndex: number;
  matchedCatalogItem: InventoryItem | null;
  lineSubtotal: number;
  isHiddenOnMobileFocus: boolean;
  onRegisterRef: (el: HTMLDivElement | null) => void;
  onToggleExpand: () => void;
  onExcludeRow: () => void;
}

export function OcrCompactRow({
  row,
  originalIndex,
  matchedCatalogItem,
  lineSubtotal,
  isHiddenOnMobileFocus,
  onRegisterRef,
  onToggleExpand,
  onExcludeRow,
}: OcrCompactRowProps) {
  return (
    <div
      ref={onRegisterRef}
      className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors ${
        isHiddenOnMobileFocus ? 'hidden lg:flex' : 'flex'
      } border-neutral-200 bg-white hover:border-brand-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-brand-700`}
    >
      <button
        type="button"
        onClick={onToggleExpand}
        className="grid min-w-0 flex-1 grid-cols-1 gap-0.5 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:grid-cols-12 sm:items-center sm:gap-2"
      >
        <div className="flex min-w-0 items-center gap-1.5 sm:col-span-6">
          <span className="text-[11px] font-bold text-neutral-400">#{originalIndex + 1}</span>
          <span className="truncate text-xs font-semibold text-neutral-900 dark:text-white">
            {row.resolution === 'new'
              ? row.newItemDraft.nama_barang
              : matchedCatalogItem?.nama_barang || row.nama_barang}
          </span>
          {row.is_highlighted && (
            <span
              role="img"
              aria-label="Bertanda stabilo"
              title="Bertanda stabilo"
              className="shrink-0"
            >
              <IconHighlight size={13} className="text-emerald-600 dark:text-emerald-400" />
            </span>
          )}
          {row.resolution === 'new' ? (
            <span className="shrink-0 rounded bg-brand-100 px-1 py-0.5 text-[9px] font-bold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
              Baru
            </span>
          ) : row.matchedByAlias ? (
            <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              Alias
            </span>
          ) : (
            <span className="shrink-0 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <IconCheck size={10} className="inline" />
              <span className="sr-only">Cocok dengan katalog</span>
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-neutral-600 sm:col-span-6 sm:justify-end dark:text-neutral-300">
          <span className="truncate">
            {row.qty} × {formatCurrency(row.harga_beli)}
            {row.diskon_value > 0
              ? ` · Disc ${
                  row.diskon_mode === 'persen'
                    ? `${row.diskon_value}%`
                    : formatCurrency(row.diskon_value)
                }`
              : ''}
          </span>
          <span className="shrink-0 font-bold text-neutral-900 dark:text-white">
            {formatCurrency(lineSubtotal)}
          </span>
        </div>
      </button>

      <button
        type="button"
        title="Lewati dari daftar"
        aria-label={`Lewati baris ${originalIndex + 1}`}
        onClick={onExcludeRow}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-500 focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:outline-none sm:h-8 sm:w-8 dark:hover:bg-rose-950/40"
      >
        <IconTrash size={14} />
      </button>

      <button
        type="button"
        onClick={onToggleExpand}
        aria-label={`Ubah baris ${originalIndex + 1}`}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:h-8 sm:w-8 dark:hover:bg-neutral-800"
      >
        <IconChevronDown size={15} />
      </button>
    </div>
  );
}

interface OcrNewItemFormProps {
  row: OcrReviewRow;
  rowError?: OcrValidationErrors[string];
  categories: Array<{ id: string; nama: string }>;
  categoryOptions: SelectOption[];
  onUpdateRowNewDraft: (rowId: string, patch: Partial<OcrNewItemDraft>) => void;
  onClearValidationError?: (rowId: string, field: 'nama' | 'kategori') => void;
}

export function OcrNewItemForm({
  row,
  rowError,
  categories,
  categoryOptions,
  onUpdateRowNewDraft,
  onClearValidationError,
}: OcrNewItemFormProps) {
  return (
    <div className="space-y-2.5">
      {row.matchResult.candidates.length > 0 && (
        <p className="flex items-start gap-1.5 rounded-lg bg-amber-100/80 px-2.5 py-1.5 text-[11px] text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            Peringatan duplikat: mirip dengan{' '}
            <strong>{row.matchResult.candidates[0].item.nama_barang}</strong>.
          </span>
        </p>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label
            htmlFor={`ocr-new-name-${row.rowId}`}
            className="mb-0.5 block text-[10px] font-semibold text-neutral-500"
          >
            Nama Barang Baru *
          </label>
          <input
            id={`ocr-new-name-${row.rowId}`}
            type="text"
            aria-invalid={Boolean(rowError?.nama)}
            value={row.newItemDraft.nama_barang}
            onChange={(e) => {
              onUpdateRowNewDraft(row.rowId, {
                nama_barang: e.target.value,
              });
              if (e.target.value.trim()) {
                onClearValidationError?.(row.rowId, 'nama');
              }
            }}
            className={`min-h-10 w-full rounded-lg border bg-white px-2.5 py-1.5 text-base focus:outline-none sm:min-h-0 sm:text-xs dark:bg-neutral-900 dark:text-white ${
              rowError?.nama
                ? 'border-rose-500 focus:border-rose-600'
                : 'border-neutral-300 focus:border-brand-500 dark:border-neutral-700'
            }`}
          />
          {rowError?.nama && (
            <p role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
              {rowError.nama}
            </p>
          )}
        </div>
        <div>
          <label
            htmlFor={`ocr-new-cat-${row.rowId}`}
            className="mb-0.5 block text-[10px] font-semibold text-neutral-500"
          >
            Kategori *
          </label>
          <SelectInput
            triggerId={`ocr-new-cat-${row.rowId}`}
            ariaLabel={`Kategori barang baru ${row.newItemDraft.nama_barang}`}
            value={row.newItemDraft.id_kategori || ''}
            error={rowError?.kategori}
            onChange={(val) => {
              const cat = categories.find((c) => c.id === val);
              onUpdateRowNewDraft(row.rowId, {
                id_kategori: cat?.id || null,
                kategori: cat?.nama || 'Umum',
              });
              if (cat?.id) {
                onClearValidationError?.(row.rowId, 'kategori');
              }
            }}
            options={categoryOptions}
            placeholder="Pilih kategori..."
            inputSize="sm"
            searchable
            usePortal
          />
        </div>
        <div>
          <label
            htmlFor={`ocr-new-price-${row.rowId}`}
            className="mb-0.5 block text-[10px] font-semibold text-neutral-500"
          >
            Harga Jual (Default +20%)
          </label>
          <PriceInput
            id={`ocr-new-price-${row.rowId}`}
            inputSize="sm"
            value={row.newItemDraft.harga_jual}
            onChange={(val) => onUpdateRowNewDraft(row.rowId, { harga_jual: val })}
            className="bg-white dark:bg-neutral-900"
          />
        </div>
        <div className="sm:col-span-2">
          <label
            htmlFor={`ocr-new-barcode-${row.rowId}`}
            className="mb-0.5 block text-[10px] font-semibold text-neutral-500"
          >
            Barcode (Opsional — kosongkan untuk auto-generate)
          </label>
          <input
            id={`ocr-new-barcode-${row.rowId}`}
            type="text"
            value={row.newItemDraft.barcode}
            onChange={(e) => onUpdateRowNewDraft(row.rowId, { barcode: e.target.value })}
            placeholder="Auto-generate jika dikosongkan"
            className="min-h-10 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-base focus:border-brand-500 focus:outline-none sm:min-h-0 sm:text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
          />
        </div>
      </div>
    </div>
  );
}

interface OcrCustomNotePanelProps {
  customNote: string;
  onCustomNoteChange: (note: string) => void;
  hasSupplierContext: boolean;
  rememberCustomNote: boolean;
  onRememberCustomNoteChange?: (remember: boolean) => void;
  supplierName: string;
  isScanning: boolean;
  onClose: () => void;
  onApplyAndRescan: () => void;
}

export function OcrCustomNotePanel({
  customNote,
  onCustomNoteChange,
  hasSupplierContext,
  rememberCustomNote,
  onRememberCustomNoteChange,
  supplierName,
  isScanning,
  onClose,
  onApplyAndRescan,
}: OcrCustomNotePanelProps) {
  return (
    <div className="space-y-2 rounded-xl border border-brand-200 bg-brand-50/40 p-3 dark:border-brand-900/60 dark:bg-brand-950/25">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="ocr-review-custom-note"
          className="text-[11px] font-bold tracking-wide text-brand-900 uppercase dark:text-brand-200"
        >
          Aturan Khusus Nota
        </label>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-800 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:hover:bg-neutral-800"
        >
          Tutup
        </button>
      </div>
      <textarea
        id="ocr-review-custom-note"
        rows={2}
        maxLength={500}
        value={customNote}
        onChange={(e) => onCustomNoteChange(e.target.value)}
        placeholder="Contoh: Qty stabilo hijau = diskon Rp 500/pcs"
        className="w-full resize-none rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:outline-none sm:text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {hasSupplierContext && onRememberCustomNoteChange ? (
          <label
            htmlFor="ocr-review-remember-note"
            className="flex cursor-pointer items-center gap-1.5 text-[11px] text-neutral-600 dark:text-neutral-400"
          >
            <input
              id="ocr-review-remember-note"
              type="checkbox"
              checked={rememberCustomNote}
              onChange={(e) => onRememberCustomNoteChange(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-brand-600"
            />
            <span>Ingat untuk {supplierName || 'supplier ini'}</span>
          </label>
        ) : (
          <span />
        )}
        <button
          type="button"
          disabled={isScanning}
          onClick={onApplyAndRescan}
          className="btn-press inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand-600 px-3 text-[11px] font-semibold text-white hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-50"
        >
          <IconRefresh size={13} />
          Terapkan &amp; Scan Ulang
        </button>
      </div>
    </div>
  );
}

interface OcrHighlightBarProps {
  highlightedCount: number;
  computedHighlightedQty: number;
  highlightedQtyWritten: number | null;
  isQtyMatch: boolean | null;
  bulkHighlightRp: number;
  onBulkHighlightRpChange: (val: number) => void;
  onApplyAll: () => void;
}

export function OcrHighlightBar({
  highlightedCount,
  computedHighlightedQty,
  highlightedQtyWritten,
  isQtyMatch,
  bulkHighlightRp,
  onBulkHighlightRpChange,
  onApplyAll,
}: OcrHighlightBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
        <IconHighlight size={14} className="text-emerald-600 dark:text-emerald-400" />
        <span>
          Stabilo: {computedHighlightedQty}
          {highlightedQtyWritten != null ? `/${highlightedQtyWritten}` : ''} qty
        </span>
        {isQtyMatch === false && (
          <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
            Cek Qty
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <div className="w-32 sm:w-28">
          <PriceInput
            inputSize="sm"
            ariaLabel="Nominal diskon per unit untuk item stabilo"
            value={bulkHighlightRp}
            onChange={onBulkHighlightRpChange}
            prefix="Rp"
            className="border-emerald-300 bg-white dark:border-emerald-700 dark:bg-neutral-900"
          />
        </div>
        <button
          type="button"
          disabled={highlightedCount === 0 || bulkHighlightRp <= 0}
          onClick={onApplyAll}
          className="btn-press min-h-10 rounded-lg bg-emerald-600 px-3 text-xs font-semibold whitespace-nowrap text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none disabled:opacity-50 sm:min-h-8 sm:px-2.5 sm:text-[11px]"
        >
          Terapkan
        </button>
      </div>
    </div>
  );
}

interface OcrCatalogMatchingSectionProps {
  row: OcrReviewRow;
  rowError?: OcrValidationErrors[string];
  catalog: InventoryItem[];
  catalogOptions: SelectOption[];
  categories: Array<{ id: string; nama: string }>;
  categoryOptions: SelectOption[];
  onToggleNewItem: () => void;
  onResolveCatalogMatch: (
    row: OcrReviewRow,
    inventoryId: string | null,
    itemName: string,
    matchedByAlias: boolean,
  ) => void;
  onUpdateRowNewDraft: (rowId: string, patch: Partial<OcrNewItemDraft>) => void;
  onClearValidationError?: (rowId: string, field: 'nama' | 'kategori') => void;
}

export function OcrCatalogMatchingSection({
  row,
  rowError,
  catalog,
  catalogOptions,
  categories,
  categoryOptions,
  onToggleNewItem,
  onResolveCatalogMatch,
  onUpdateRowNewDraft,
  onClearValidationError,
}: OcrCatalogMatchingSectionProps) {
  return (
    <div className="space-y-2 rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-2.5 dark:border-neutral-800 dark:bg-neutral-950/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
          Pencocokan Katalog
        </span>
        <button
          type="button"
          onClick={onToggleNewItem}
          className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] sm:min-h-8 sm:px-2.5 sm:text-[11px] ${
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
            triggerId={`ocr-select-${row.rowId}`}
            ariaLabel={`Pilih barang katalog untuk ${row.nama_barang}`}
            value={row.selectedInventoryId || ''}
            onChange={(val) => {
              const picked = val ? catalog.find((c) => c.id === val) : null;
              onResolveCatalogMatch(row, val || null, picked?.nama_barang || row.nama_barang, false);
            }}
            options={catalogOptions}
            placeholder="Cari & pilih barang katalog..."
            inputSize="sm"
            searchable
            clearable
            usePortal
          />

          {row.matchResult.candidates.length > 0 && row.resolution !== 'existing' && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                Mungkin maksud Anda:
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:gap-1.5">
                {row.matchResult.candidates.map((cand, candIdx) => (
                  <button
                    key={cand.item.id}
                    type="button"
                    onClick={() =>
                      onResolveCatalogMatch(
                        row,
                        cand.item.id,
                        cand.item.nama_barang,
                        cand.matchReasons.some((r) => r.toLowerCase().includes('alias')),
                      )
                    }
                    className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] lg:min-h-10 lg:w-auto lg:rounded-lg lg:px-2.5 lg:py-1.5 ${
                      candIdx === 0
                        ? 'border-brand-300 bg-brand-50/40 ring-1 ring-brand-200/70 hover:border-brand-500 hover:bg-brand-50 dark:border-brand-700 dark:bg-brand-950/30 dark:ring-brand-800/60'
                        : 'border-neutral-200 bg-white hover:border-brand-400 hover:bg-brand-50/40 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:border-brand-600'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm leading-snug font-semibold text-neutral-900 lg:text-[11px] dark:text-neutral-100">
                          {cand.item.nama_barang}
                        </span>
                        {candIdx === 0 && !cand.isDiscontinued && (
                          <span className="rounded-md bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-700 dark:bg-brand-900/60 dark:text-brand-300">
                            Terbaik
                          </span>
                        )}
                        {cand.isDiscontinued && (
                          <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                            Discontinued
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-neutral-500 lg:text-[10px] dark:text-neutral-400">
                        <span>
                          HPP {formatCurrency(Number(cand.item.harga_beli_terakhir || 0))}
                        </span>
                        {cand.matchReasons.map((reason, rIdx) => (
                          <span
                            key={rIdx}
                            className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                          >
                            {reason}
                          </span>
                        ))}
                      </div>
                    </div>
                    <IconChevronRight size={18} className="shrink-0 text-neutral-400 lg:hidden" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <OcrNewItemForm
          row={row}
          rowError={rowError}
          categories={categories}
          categoryOptions={categoryOptions}
          onUpdateRowNewDraft={onUpdateRowNewDraft}
          onClearValidationError={onClearValidationError}
        />
      )}
    </div>
  );
}

interface OcrMobileFocusNavBarProps {
  safeFocusIndex: number;
  totalVisible: number;
  mobileNavHost: HTMLElement | null;
  onNavigate: (nextIndex: number) => void;
}

export function OcrMobileFocusNavBar({
  safeFocusIndex,
  totalVisible,
  mobileNavHost,
  onNavigate,
}: OcrMobileFocusNavBarProps) {
  const navBar = (
    <div
      className={`flex items-center justify-between gap-2 lg:hidden ${
        mobileNavHost
          ? 'border-t border-neutral-200 bg-white/95 px-4 py-2 backdrop-blur-sm dark:border-neutral-800 dark:bg-neutral-900/95'
          : 'pt-1'
      }`}
    >
      <button
        type="button"
        disabled={safeFocusIndex === 0}
        onClick={() => onNavigate(safeFocusIndex - 1)}
        className="btn-press inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
      >
        <IconChevronLeft size={16} />
        Sebelumnya
      </button>
      <span className="shrink-0 px-1.5 text-xs font-bold tabular-nums text-neutral-600 dark:text-neutral-300">
        {safeFocusIndex + 1} / {totalVisible}
      </span>
      <button
        type="button"
        disabled={safeFocusIndex >= totalVisible - 1}
        onClick={() => onNavigate(safeFocusIndex + 1)}
        className="btn-press inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-brand-600 px-3 text-xs font-semibold text-white hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40"
      >
        Berikutnya
        <IconChevronRight size={16} />
      </button>
    </div>
  );

  return mobileNavHost ? createPortal(navBar, mobileNavHost) : navBar;
}
