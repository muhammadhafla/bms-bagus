'use client';

import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { IconScan, IconCamera } from '@tabler/icons-react';
import { inventoryApi } from '@/lib/api';
import { supabase } from '@/lib/api/client';
import { InventoryItem } from '@/types/inventory';
import { debounce, normalizeBarcode } from '@/lib/utils';
import { Badge } from '@/components/ui';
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

export interface WarehouseMobileCameraScanConfig {
  enabled: boolean;
  defaultMode?: ScannerMode;
  allowModeToggle?: boolean;
  title?: string;
  subtitle?: string;
}

export interface WarehouseSearchResultItem {
  inventory_id: string;
  nama_barang: string;
  kode_barcode: string;
  unit: string;
  stok_tersedia: number;
  harga_beli_terakhir?: number | null;
  rak_lokasi?: string | null;
  similarity?: number;
}

export interface WarehouseBarcodeSearchProps {
  gudangAsalId: string;
  onItemSelected: (
    item: WarehouseSearchResultItem,
    meta?: { source: 'manual' | 'camera'; mode?: ScannerMode },
  ) => Promise<ScanResultFeedback | void> | ScanResultFeedback | void;
  onOutOfStock?: (item: WarehouseSearchResultItem) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  mobileCameraScan?: WarehouseMobileCameraScanConfig;
}

export interface WarehouseBarcodeSearchRef {
  clearInput: () => void;
  focus: () => void;
  openCameraScanner?: () => void;
}

export const WarehouseBarcodeSearch = React.forwardRef<
  WarehouseBarcodeSearchRef,
  WarehouseBarcodeSearchProps
>(({ gudangAsalId, onItemSelected, onOutOfStock, disabled = false, autoFocus = true, placeholder = 'Scan barcode atau cari nama barang di gudang asal...', mobileCameraScan }, ref) => {
  const [barcodeInput, setBarcodeInput] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchSelectedIndex, setSearchSelectedIndex] = useState<number>(-1);
  const [searchResults, setSearchResults] = useState<WarehouseSearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const isMobileScanner = useIsMobileScannerDevice();
  const showCameraButton = Boolean(mobileCameraScan?.enabled && isMobileScanner);

  const searchSeqRef = useRef(0);
  const isProcessingBarcodeRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const focusInput = useCallback(() => {
    setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  React.useImperativeHandle(ref, () => ({
    clearInput: () => {
      setBarcodeInput('');
      setShowDropdown(false);
      setSearchSelectedIndex(-1);
    },
    focus: focusInput,
    openCameraScanner: () => {
      if (showCameraButton && !disabled && !loading) {
        unlockScannerAudio();
        setIsScannerOpen(true);
      } else {
        focusInput();
      }
    },
  }));

  useEffect(() => {
    if (autoFocus) {
      focusInput();
    }
  }, [autoFocus, focusInput]);

  useEffect(() => {
    if (searchSelectedIndex >= 0) {
      const el = document.getElementById(`warehouse-search-item-${searchSelectedIndex}`);
      if (el) {
        el.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [searchSelectedIndex]);

  // Fetch stocks in specific warehouse for the given items
  const enrichWithWarehouseStock = useCallback(
    async (items: Array<InventoryItem & { similarity?: number }>): Promise<WarehouseSearchResultItem[]> => {
      if (!gudangAsalId || items.length === 0) {
        return items.map((it) => ({
          inventory_id: it.id,
          nama_barang: it.nama_barang,
          kode_barcode: it.kode_barcode || '',
          unit: it.unit || 'pcs',
          stok_tersedia: 0,
          harga_beli_terakhir: it.harga_beli_terakhir ?? 0,
          rak_lokasi: null,
          similarity: it.similarity,
        }));
      }

      const itemIds = items.map((it) => it.id);
      const { data: stocksData } = await supabase
        .from('inventory_stocks')
        .select('inventory_id, stok, rak_lokasi')
        .eq('gudang_id', gudangAsalId)
        .in('inventory_id', itemIds);

      const stockMap = new Map<string, { stok: number; rak_lokasi?: string | null }>();
      (stocksData || []).forEach((row: any) => {
        stockMap.set(row.inventory_id, {
          stok: row.stok || 0,
          rak_lokasi: row.rak_lokasi,
        });
      });

      return items.map((it) => {
        const stockInfo = stockMap.get(it.id);
        return {
          inventory_id: it.id,
          nama_barang: it.nama_barang,
          kode_barcode: it.kode_barcode || '',
          unit: it.unit || 'pcs',
          stok_tersedia: stockInfo ? stockInfo.stok : 0,
          harga_beli_terakhir: it.harga_beli_terakhir ?? 0,
          rak_lokasi: stockInfo?.rak_lokasi || null,
          similarity: it.similarity,
        };
      });
    },
    [gudangAsalId],
  );

  const handleSearch = useCallback(
    async (query: string) => {
      const seq = ++searchSeqRef.current;
      const cleanQuery = query.trim();

      if (cleanQuery.length < 2) {
        setSearchResults([]);
        setShowDropdown(false);
        setSearchSelectedIndex(-1);
        return;
      }

      setLoading(true);
      try {
        const result = await inventoryApi.fuzzySearch(cleanQuery, [], 15);
        if (seq !== searchSeqRef.current) return;

        if (!result.error && result.data) {
          const activeItems = result.data.filter((it) => !it.is_discontinued);
          const enriched = await enrichWithWarehouseStock(activeItems);
          if (seq !== searchSeqRef.current) return;

          setSearchResults(enriched);
          setShowDropdown(cleanQuery.length >= 2);
        }
      } catch (err) {
        console.error('Error during warehouse fuzzy search:', err);
      } finally {
        if (seq === searchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [enrichWithWarehouseStock],
  );

  const debouncedSearch = useMemo(
    () => debounce((query: string) => handleSearch(query), 250),
    [handleSearch],
  );

  const handleBarcodeSubmit = useCallback(
    async (input: string) => {
      if (loading || disabled || isProcessingBarcodeRef.current) return;

      const normalized = normalizeBarcode(input);
      if (!normalized) return;

      isProcessingBarcodeRef.current = true;
      setLoading(true);

      try {
        const exactResult = await inventoryApi.getByExactBarcode(normalized);

        if (exactResult.data && !exactResult.data.is_discontinued) {
          const enriched = await enrichWithWarehouseStock([exactResult.data]);
          if (enriched.length > 0) {
            const target = enriched[0];
            if (target.stok_tersedia <= 0) {
              onOutOfStock?.(target);
              return;
            }
            await onItemSelected(target, { source: 'manual' });
            setBarcodeInput('');
            setShowDropdown(false);
            return;
          }
        }

        const fuzzyResult = await inventoryApi.fuzzySearch(normalized, [], 10);
        if (fuzzyResult.data && fuzzyResult.data.length > 0) {
          const active = fuzzyResult.data.filter((it) => !it.is_discontinued);
          const exactMatch = active.find((it) => it.similarity === 100);
          if (exactMatch) {
            const enriched = await enrichWithWarehouseStock([exactMatch]);
            if (enriched.length > 0) {
              const target = enriched[0];
              if (target.stok_tersedia <= 0) {
                onOutOfStock?.(target);
                return;
              }
              await onItemSelected(target, { source: 'manual' });
              setBarcodeInput('');
              setShowDropdown(false);
              return;
            }
          }
        }
      } catch (err) {
        console.error('Error submitting barcode:', err);
      } finally {
        isProcessingBarcodeRef.current = false;
        setLoading(false);
        focusInput();
      }
    },
    [loading, disabled, enrichWithWarehouseStock, onItemSelected, onOutOfStock, focusInput],
  );

  const handleCameraScan = useCallback(
    async (decodedText: string, mode: ScannerMode): Promise<ScanResultFeedback> => {
      if (disabled) {
        return { status: 'error', message: 'Pencarian sedang dinonaktifkan.' };
      }
      if (!gudangAsalId) {
        return { status: 'error', message: 'Pilih gudang asal terlebih dahulu.' };
      }

      const normalized = normalizeBarcode(decodedText);
      if (!normalized) {
        return { status: 'not_found', message: 'QR Code tidak valid.' };
      }

      try {
        let matchedItem: (InventoryItem & { similarity?: number }) | null = null;

        const exactResult = await inventoryApi.getByExactBarcode(normalized);
        if (exactResult.data) {
          matchedItem = exactResult.data;
        } else {
          const fuzzyResult = await inventoryApi.fuzzySearch(normalized, [], 10);
          const exactMatch = fuzzyResult.data?.find((item) => item.similarity === 100);
          if (exactMatch) {
            matchedItem = exactMatch;
          }
        }

        if (!matchedItem) {
          return {
            status: 'not_found',
            message: `QR "${normalized}" tidak ditemukan`,
          };
        }

        if (matchedItem.is_discontinued) {
          return {
            status: 'error',
            message: `${matchedItem.nama_barang} berstatus discontinue`,
          };
        }

        const enriched = await enrichWithWarehouseStock([matchedItem]);
        const target = enriched[0];
        if (!target || target.stok_tersedia <= 0) {
          return {
            status: 'error',
            message: `Stok ${matchedItem.nama_barang} di gudang asal kosong (0)`,
          };
        }

        const feedback = await onItemSelected(target, {
          source: 'camera',
          mode,
        });
        setBarcodeInput('');
        setShowDropdown(false);
        return (
          feedback ?? {
            status: 'success',
            message: `${target.nama_barang} ditambahkan`,
          }
        );
      } catch (err) {
        console.error('Error searching scanned warehouse QR:', err);
        return { status: 'error', message: 'Gagal memeriksa stok barang.' };
      }
    },
    [disabled, enrichWithWarehouseStock, gudangAsalId, onItemSelected],
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handleBarcodeSubmit(barcodeInput);
      }}
      className="relative flex-1"
    >
      <div className="pointer-events-none absolute top-1/2 left-4 z-10 -translate-y-1/2 text-neutral-400">
        <IconScan size={22} />
      </div>
      <input
        ref={inputRef}
        type="text"
        enterKeyHint="search"
        placeholder={placeholder}
        value={barcodeInput}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(e) => {
          setBarcodeInput(e.target.value);
          setSearchSelectedIndex(-1);
          debouncedSearch(e.target.value);
        }}
        onFocus={() => {
          if (barcodeInput.length >= 2 && searchResults.length > 0) {
            setShowDropdown(true);
          }
        }}
        onBlur={() => {
          setTimeout(() => setShowDropdown(false), 250);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && showDropdown) {
            e.preventDefault();
            e.stopPropagation();
            setShowDropdown(false);
            return;
          }

          if (!showDropdown || searchResults.length === 0) return;

          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSearchSelectedIndex((prev) => Math.min(prev + 1, searchResults.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSearchSelectedIndex((prev) => Math.max(prev - 1, -1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (searchSelectedIndex >= 0 && searchSelectedIndex < searchResults.length) {
              const selected = searchResults[searchSelectedIndex];
              if (selected.stok_tersedia > 0) {
                void onItemSelected(selected, { source: 'manual' });
                setBarcodeInput('');
                setShowDropdown(false);
              } else {
                onOutOfStock?.(selected);
              }
            } else {
              void handleBarcodeSubmit(barcodeInput);
            }
          }
        }}
        disabled={loading || disabled}
        className={`focus:ring-brand-500 w-full rounded-2xl border border-neutral-200 bg-white py-3.5 pl-12 text-base shadow-sm backdrop-blur-md transition-all focus:ring-2 focus:outline-none focus:ring-inset lg:text-lg dark:border-neutral-700 dark:bg-neutral-900 ${
          showCameraButton ? 'pr-14' : 'pr-10'
        }`}
        autoFocus={autoFocus}
      />

      {showCameraButton && (
        <button
          type="button"
          disabled={loading || disabled}
          onPointerDown={() => {
            void import('@/components/ui/MobileQrScannerModal');
          }}
          onClick={() => {
            unlockScannerAudio();
            setIsScannerOpen(true);
          }}
          title="Pindai QR dengan kamera"
          aria-label="Pindai QR dengan kamera"
          className="border-brand-200/80 bg-brand-50 text-brand-700 hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-950/60 dark:text-brand-300 absolute top-1/2 right-2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl border transition-all active:scale-95 disabled:opacity-50"
        >
          <IconCamera size={20} />
        </button>
      )}

      {loading && (
        <div
          className={`absolute top-1/2 -translate-y-1/2 text-xs text-neutral-400 ${
            showCameraButton ? 'right-14' : 'right-4'
          }`}
        >
          Mencari...
        </div>
      )}

      {showDropdown && barcodeInput.length >= 2 && (
        <div className="absolute z-30 mt-2 max-h-[45vh] w-full scroll-pb-16 overflow-auto rounded-2xl border border-neutral-200 bg-white shadow-2xl md:max-h-80 dark:border-neutral-700 dark:bg-neutral-900">
          {searchResults.length === 0 ? (
            <div className="p-4 text-center text-xs text-neutral-400">
              Tidak ada barang yang cocok dengan &quot;{barcodeInput}&quot;
            </div>
          ) : (
            searchResults.map((item, idx) => {
              const isZeroStock = item.stok_tersedia <= 0;
              const isSelected = searchSelectedIndex === idx;

              return (
                <button
                  key={item.inventory_id}
                  id={`warehouse-search-item-${idx}`}
                  type="button"
                  disabled={isZeroStock}
                  onClick={() => {
                    if (!isZeroStock) {
                      onItemSelected(item, { source: 'manual' });
                      setBarcodeInput('');
                      setShowDropdown(false);
                      focusInput();
                    }
                  }}
                  className={`flex min-h-12 w-full items-center justify-between gap-2 border-b border-neutral-100 px-4 py-3 text-left transition-colors last:border-0 ${
                    isZeroStock
                      ? 'cursor-not-allowed opacity-50 bg-neutral-50/50 dark:bg-neutral-900/30'
                      : isSelected
                      ? 'bg-brand-50 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/40'
                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-800'
                  }`}
                >
                  <div className="flex flex-col text-left flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                        {item.nama_barang}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                      <span>{item.kode_barcode || 'Tanpa barcode'}</span>
                      {item.rak_lokasi && (
                        <>
                          <span>•</span>
                          <span>Rak: {item.rak_lokasi}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.similarity !== undefined && item.similarity < 100 && (
                      <span className="hidden rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 sm:inline-block dark:bg-neutral-800 dark:text-neutral-300">
                        {item.similarity}% cocok
                      </span>
                    )}

                    <div className="text-right">
                      {isZeroStock ? (
                        <Badge variant="danger" size="sm">
                          Stok: 0
                        </Badge>
                      ) : (
                        <Badge variant="success" size="sm">
                          Stok: {item.stok_tersedia} {item.unit}
                        </Badge>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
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
              setBarcodeInput(prefillCode);
              void handleSearch(prefillCode);
              setShowDropdown(true);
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

WarehouseBarcodeSearch.displayName = 'WarehouseBarcodeSearch';
