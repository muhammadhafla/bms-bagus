'use client';

import React, { useState, useRef, useCallback, useEffect, useMemo, useId } from 'react';
import dynamic from 'next/dynamic';
import { IconScan, IconX, IconCamera } from '@tabler/icons-react';
import { AggregatedReturnItem } from '@/lib/api/return';
import { formatCurrency, normalizeBarcode } from '@/lib/utils';
import type { SharedBarcodeSearchRef } from '@/components/inventory/SharedBarcodeSearch';
import { useIsMobileScannerDevice } from '@/hooks/useIsMobileScannerDevice';
import { unlockScannerAudio } from '@/lib/utils/scannerBeep';
import type {
  ScannerMode,
  ScanResultFeedback,
} from '@/components/ui/MobileQrScannerModal';

const MobileQrScannerModal = dynamic(
  () => import('@/components/ui/MobileQrScannerModal'),
  { ssr: false },
);

export interface SupplierMobileCameraScanConfig {
  enabled: boolean;
  defaultMode?: ScannerMode;
  allowModeToggle?: boolean;
  title?: string;
  subtitle?: string;
}

interface SupplierReturnSearchProps {
  items: AggregatedReturnItem[];
  supplierNama: string;
  onSelectItem: (
    item: AggregatedReturnItem,
    meta?: { source: 'manual' | 'camera'; mode?: ScannerMode },
  ) => void;
  onError?: (msg: string) => void;
  disabled?: boolean;
  mobileCameraScan?: SupplierMobileCameraScanConfig;
}

const MAX_DROPDOWN_ITEMS = 50;

export const SupplierReturnSearch = React.forwardRef<
  SharedBarcodeSearchRef,
  SupplierReturnSearchProps
>(({ items, supplierNama, onSelectItem, onError, disabled = false, mobileCameraScan }, ref) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const isMobileScanner = useIsMobileScannerDevice();
  const showCameraButton = Boolean(mobileCameraScan?.enabled && isMobileScanner);

  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const focusInput = useCallback(() => {
    setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  React.useImperativeHandle(ref, () => ({
    clearInput: () => {
      setQuery('');
      setIsOpen(false);
      setHighlightedIndex(-1);
    },
    focus: focusInput,
    openCameraScanner: () => {
      if (showCameraButton && !disabled) {
        unlockScannerAudio();
        setIsScannerOpen(true);
      } else {
        focusInput();
      }
    },
  }));

  useEffect(() => {
    if (highlightedIndex >= 0) {
      const el = document.getElementById(`${listboxId}-option-${highlightedIndex}`);
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex, listboxId]);

  const { visibleItems, totalMatches } = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const filtered = trimmed
      ? items.filter((it) => {
          const nameMatch = it.nama_barang.toLowerCase().includes(trimmed);
          const barcodeMatch = it.barcode ? it.barcode.toLowerCase().includes(trimmed) : false;
          return nameMatch || barcodeMatch;
        })
      : items;

    const sorted = [...filtered].sort((a, b) => {
      const aAvail = a.max_retur_allowed > 0 ? 1 : 0;
      const bAvail = b.max_retur_allowed > 0 ? 1 : 0;
      if (aAvail !== bAvail) return bAvail - aAvail;
      return a.nama_barang.localeCompare(b.nama_barang, 'id');
    });

    return {
      visibleItems: sorted.slice(0, MAX_DROPDOWN_ITEMS),
      totalMatches: sorted.length,
    };
  }, [items, query]);

  const handlePick = useCallback(
    (
      item: AggregatedReturnItem,
      meta?: { source: 'manual' | 'camera'; mode?: ScannerMode },
    ) => {
      if (item.max_retur_allowed <= 0) {
        onError?.(
          `Stok fisik "${item.nama_barang}" di gudang ini habis (0 pcs), sisa nota beli ${item.total_qty_remaining} pcs.`,
        );
        return;
      }
      onSelectItem(item, meta);
      setQuery('');
      setIsOpen(false);
      setHighlightedIndex(-1);
      if (!(meta?.source === 'camera' && meta.mode === 'continuous')) {
        focusInput();
      }
    },
    [onSelectItem, onError, focusInput],
  );

  const handleCameraScan = useCallback(
    (decodedText: string, mode: ScannerMode): ScanResultFeedback => {
      if (disabled) {
        return { status: 'error', message: 'Memuat katalog supplier...' };
      }

      const trimmed = decodedText.trim();
      if (!trimmed) {
        return { status: 'not_found', message: 'QR Code tidak valid.' };
      }

      const normalized = normalizeBarcode(trimmed).toLowerCase();
      const exactBarcode = items.find(
        (it) => it.barcode && normalizeBarcode(it.barcode).toLowerCase() === normalized,
      );

      if (!exactBarcode) {
        return {
          status: 'not_found',
          message: `Barang "${trimmed}" tidak ada di riwayat ${supplierNama}`,
        };
      }

      if (exactBarcode.max_retur_allowed <= 0) {
        return {
          status: 'error',
          message: `Stok retur "${exactBarcode.nama_barang}" habis (0 pcs)`,
        };
      }

      if (exactBarcode.return_qty >= exactBarcode.max_retur_allowed) {
        return {
          status: 'duplicate',
          message: `Kuota retur "${exactBarcode.nama_barang}" sudah maksimal (${exactBarcode.max_retur_allowed} pcs)`,
        };
      }

      handlePick(exactBarcode, { source: 'camera', mode });
      return {
        status: 'success',
        message: `${exactBarcode.nama_barang} (+1)`,
      };
    },
    [disabled, handlePick, items, supplierNama],
  );

  const handleSubmit = useCallback(
    (rawInput: string) => {
      if (disabled) return;
      const trimmed = rawInput.trim();
      if (!trimmed) return;

      const normalized = normalizeBarcode(trimmed).toLowerCase();
      const exactBarcode = items.find(
        (it) => it.barcode && normalizeBarcode(it.barcode).toLowerCase() === normalized,
      );
      if (exactBarcode) {
        handlePick(exactBarcode);
        return;
      }

      if (highlightedIndex >= 0 && highlightedIndex < visibleItems.length) {
        handlePick(visibleItems[highlightedIndex]);
        return;
      }

      const selectableMatches = visibleItems.filter((it) => it.max_retur_allowed > 0);
      if (selectableMatches.length === 1) {
        handlePick(selectableMatches[0]);
        return;
      }

      const exactName = items.find((it) => it.nama_barang.toLowerCase() === trimmed.toLowerCase());
      if (exactName) {
        handlePick(exactName);
        return;
      }

      onError?.(`Barang "${trimmed}" tidak ditemukan pada riwayat pembelian ${supplierNama}.`);
    },
    [disabled, items, highlightedIndex, visibleItems, handlePick, onError, supplierNama],
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handleSubmit(query);
      }}
      className="relative flex-1"
    >
      <div className="pointer-events-none absolute top-1/2 left-4 z-10 -translate-y-1/2 text-neutral-400">
        <IconScan size={22} />
      </div>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-label={`Cari atau scan barang dari ${supplierNama}`}
        placeholder={`Cari nama, scan barcode, atau klik untuk lihat katalog ${supplierNama}...`}
        value={query}
        disabled={disabled}
        autoComplete="off"
        onChange={(e) => {
          setQuery(e.target.value);
          setHighlightedIndex(-1);
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        onClick={() => setIsOpen(true)}
        onBlur={() => {
          setTimeout(() => setIsOpen(false), 180);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setIsOpen(false);
            setHighlightedIndex(-1);
            return;
          }
          if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            setIsOpen(true);
            return;
          }
          if (!isOpen) return;

          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHighlightedIndex((prev) => Math.min(prev + 1, visibleItems.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlightedIndex((prev) => Math.max(prev - 1, -1));
          }
        }}
        className={`focus:ring-brand-500 w-full rounded-xl border border-neutral-200 bg-white py-3.5 pl-12 text-base shadow-sm backdrop-blur-md transition-all focus:ring-2 focus:outline-none focus:ring-inset lg:text-lg dark:border-neutral-700 dark:bg-neutral-900 ${
          showCameraButton ? 'pr-28' : 'pr-20'
        }`}
      />

      <div className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1.5">
        {query && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery('');
              setHighlightedIndex(-1);
              focusInput();
            }}
            aria-label="Hapus kata kunci pencarian"
            className="rounded-lg p-1 text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800"
          >
            <IconX size={16} />
          </button>
        )}
        <kbd className="hidden rounded-md border border-neutral-200 bg-neutral-100 px-1.5 py-0.5 text-[10px] font-bold text-neutral-500 sm:inline-block dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-400">
          F2
        </kbd>
        {showCameraButton && (
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={() => {
              void import('@/components/ui/MobileQrScannerModal');
            }}
            onClick={() => {
              unlockScannerAudio();
              setIsScannerOpen(true);
            }}
            title="Pindai QR dengan kamera"
            aria-label="Pindai QR dengan kamera"
            className="border-brand-200/80 bg-brand-50 text-brand-700 hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-950/60 dark:text-brand-300 flex h-8 w-8 items-center justify-center rounded-lg border transition-all active:scale-95 disabled:opacity-50"
          >
            <IconCamera size={17} />
          </button>
        )}
      </div>

      {isOpen && !disabled && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-20 mt-2 max-h-[45vh] w-full overflow-auto rounded-xl border border-neutral-200 bg-white shadow-xl md:max-h-96 dark:border-neutral-700 dark:bg-neutral-900"
        >
          {visibleItems.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
              {items.length === 0
                ? `Tidak ada barang dengan sisa kuota retur untuk ${supplierNama}.`
                : `Tidak ada barang yang cocok dengan "${query}".`}
            </div>
          ) : (
            <>
              {visibleItems.map((item, idx) => {
                const isUnavailable = item.max_retur_allowed <= 0;
                const isHighlighted = highlightedIndex === idx;

                return (
                  <button
                    key={item.inventory_id}
                    id={`${listboxId}-option-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isHighlighted}
                    aria-disabled={isUnavailable}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handlePick(item)}
                    className={`flex w-full items-center justify-between gap-3 border-b border-neutral-100 px-4 py-2.5 text-left transition-colors last:border-0 dark:border-neutral-800 ${
                      isUnavailable
                        ? 'cursor-not-allowed bg-neutral-50/70 opacity-60 dark:bg-neutral-900/50'
                        : 'hover:bg-brand-50/50 dark:hover:bg-neutral-800'
                    } ${isHighlighted ? 'bg-brand-50/70 dark:bg-neutral-800' : ''}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                          {item.nama_barang}
                        </span>
                        {item.return_qty > 0 && (
                          <span className="bg-brand-100 text-brand-700 dark:bg-brand-900/50 dark:text-brand-300 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums">
                            Di keranjang: {item.return_qty} pcs
                          </span>
                        )}
                        {isUnavailable && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            Stok gudang ini: 0 • Sisa nota: {item.total_qty_remaining}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                        <span className="font-mono">{item.barcode || 'Tanpa barcode'}</span>
                        <span>•</span>
                        <span>Stok Gudang: {item.stok_fisik}</span>
                        <span>•</span>
                        <span>Sisa Nota: {item.total_qty_remaining}</span>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="text-xs font-bold text-neutral-800 tabular-nums dark:text-neutral-200">
                        {formatCurrency(item.harga_beli_satuan)}
                      </span>
                      <span className="block text-[10px] text-neutral-400">
                        Maks retur: {item.max_retur_allowed}
                      </span>
                    </div>
                  </button>
                );
              })}
              {totalMatches > MAX_DROPDOWN_ITEMS && (
                <div className="border-t border-neutral-100 bg-neutral-50 px-4 py-2 text-center text-[11px] text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950/40">
                  Menampilkan {MAX_DROPDOWN_ITEMS} dari {totalMatches} barang. Ketik nama atau scan barcode untuk menyaring.
                </div>
              )}
            </>
          )}
        </div>
      )}
      {showCameraButton && isScannerOpen && (
        <MobileQrScannerModal
          onClose={() => setIsScannerOpen(false)}
          onScan={handleCameraScan}
          onManualInput={(prefillCode) => {
            setIsScannerOpen(false);
            if (prefillCode) {
              setQuery(prefillCode);
              setIsOpen(true);
            }
            focusInput();
          }}
          title={mobileCameraScan?.title}
          subtitle={mobileCameraScan?.subtitle}
          defaultMode={mobileCameraScan?.defaultMode}
          allowModeToggle={mobileCameraScan?.allowModeToggle}
        />
      )}
    </form>
  );
});

SupplierReturnSearch.displayName = 'SupplierReturnSearch';
