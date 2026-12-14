'use client';

import React from 'react';
import {
  IconArrowBack,
  IconX,
  IconBuildingWarehouse,
  IconAlertCircle,
  IconLock,
} from '@tabler/icons-react';
import { SelectInput } from '@/components/ui/SelectInput';
import DateInput from '@/components/ui/DateInput';
import {
  SharedBarcodeSearch,
  SharedBarcodeSearchRef,
} from '@/components/inventory/SharedBarcodeSearch';
import { AggregatedReturnItem } from '@/lib/api/return';
import { Gudang } from '@/types/warehouse';
import { Supplier } from '@/lib/api/supplier';
import { InventoryItem } from '@/types/inventory';
import { getLocalDateString } from '@/lib/utils';
import { SupplierReturnSearch } from './SupplierReturnSearch';
import type { ScannerMode, ScanResultFeedback } from '@/components/ui/MobileQrScannerModal';

interface ReturnHeaderControlsProps {
  onBack: () => void;
  selectedSupplier: Supplier | null;
  onClearSupplierOrPrompt: () => void;
  warehouses: Gudang[];
  selectedGudangId: string;
  selectedGudangNama: string;
  canSwitchGudang: boolean;
  onGudangChange: (gudangId: string) => void;
  tanggal: string;
  onTanggalChange: (tanggal: string) => void;
  error: string | null;
  onDismissError: () => void;
  searchRef: React.RefObject<SharedBarcodeSearchRef | null>;
  onItemSelected: (
    item: InventoryItem,
    meta?: { source: 'manual' | 'camera'; mode?: ScannerMode },
  ) => Promise<ScanResultFeedback | void> | ScanResultFeedback | void;
  onSelectAggregatedItem: (
    item: AggregatedReturnItem,
    meta?: { source: 'manual' | 'camera'; mode?: ScannerMode },
  ) => void;
  onSearchError: (msg: string) => void;
  aggregatedItems: AggregatedReturnItem[];
  loadingItems: boolean;
  suppliers: Supplier[];
  onSelectSupplier: (supplier: Supplier) => void;
}

export function ReturnHeaderControls({
  onBack,
  selectedSupplier,
  onClearSupplierOrPrompt,
  warehouses,
  selectedGudangId,
  selectedGudangNama,
  canSwitchGudang,
  onGudangChange,
  tanggal,
  onTanggalChange,
  error,
  onDismissError,
  searchRef,
  onItemSelected,
  onSelectAggregatedItem,
  onSearchError,
  aggregatedItems,
  loadingItems,
  suppliers,
  onSelectSupplier,
}: ReturnHeaderControlsProps) {
  const todayStr = getLocalDateString();

  return (
    <div className="animate-fade-in-up mb-4 flex-shrink-0 transition-all duration-300 lg:mb-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="focus-visible:ring-brand-500 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200/70 bg-white/80 text-neutral-600 shadow-sm transition hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:outline-none active:scale-[0.98] dark:border-neutral-800 dark:bg-neutral-900/80 dark:text-neutral-300 dark:hover:bg-neutral-800"
            aria-label="Kembali"
          >
            <IconArrowBack className="h-5 w-5" stroke={2} />
          </button>
          <div>
            <h1 className="from-brand-600 to-brand-400 dark:from-brand-400 dark:to-brand-200 bg-gradient-to-r bg-clip-text text-xl font-extrabold tracking-tight text-transparent lg:text-3xl">
              Retur Pembelian
            </h1>
            <p className="text-xs font-medium text-neutral-500 lg:text-sm dark:text-neutral-400">
              Pengembalian barang rusak, cacat, atau konsinyasi ke supplier
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedSupplier && (
            <div className="border-brand-200 bg-brand-50/70 dark:border-brand-900/40 dark:bg-brand-950/40 flex h-11 items-center gap-2 rounded-xl border px-3.5 shadow-sm">
              <span className="text-xs text-neutral-500 dark:text-neutral-400">Supplier:</span>
              <span className="text-brand-700 dark:text-brand-300 text-xs font-bold sm:text-sm">
                {selectedSupplier.nama}
              </span>
              <button
                type="button"
                onClick={onClearSupplierOrPrompt}
                className="hover:bg-brand-100 hover:text-danger-500 focus-visible:ring-brand-500 dark:hover:bg-brand-900/60 ml-1 rounded-md p-1 text-neutral-400 transition focus-visible:ring-2 focus-visible:outline-none"
                title="Ganti Supplier"
                aria-label="Ganti Supplier"
              >
                <IconX className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="w-40 shrink-0">
            <DateInput
              value={tanggal}
              onChange={(val) => onTanggalChange(val || todayStr)}
              max={todayStr}
              aria-label="Tanggal Retur"
              className="!h-11 !rounded-xl !border !border-neutral-200 !bg-white/80 !px-3 !py-0 text-xs font-semibold shadow-sm sm:text-sm dark:!border-neutral-800 dark:!bg-neutral-900/80"
            />
          </div>

          {warehouses.length > 0 && (
            <div className="flex h-11 items-center gap-2 rounded-xl border border-neutral-200 bg-white/80 px-3 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/80">
              <IconBuildingWarehouse className="text-brand-500 h-4 w-4 shrink-0" />
              <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">
                Gudang:
              </span>
              {canSwitchGudang ? (
                <div className="min-w-[200px] sm:w-56">
                  <SelectInput
                    value={selectedGudangId}
                    onChange={onGudangChange}
                    options={warehouses.map((g) => ({
                      value: g.id,
                      label: `${g.nama}${g.is_default ? ' [Pusat]' : ''}`,
                    }))}
                    inputSize="sm"
                  />
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800 sm:text-sm dark:text-neutral-200">
                  <span className="max-w-[220px] truncate">{selectedGudangNama}</span>
                  <IconLock
                    className="h-3.5 w-3.5 shrink-0 text-neutral-400"
                    title="Gudang terkunci sesuai penugasan cabang"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="border-danger-200 bg-danger-50 text-danger-700 dark:border-danger-800/60 dark:bg-danger-950/40 dark:text-danger-300 mt-3 flex items-center gap-2 rounded-xl border p-3 text-xs sm:text-sm"
        >
          <IconAlertCircle className="text-danger-500 h-5 w-5 shrink-0" />
          <span className="flex-1 font-medium">{error}</span>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Tutup pesan error"
            className="text-danger-400 hover:text-danger-600 focus-visible:ring-danger-500 rounded-md p-1 focus-visible:ring-2 focus-visible:outline-none"
          >
            <IconX className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1">
          {selectedSupplier ? (
            <SupplierReturnSearch
              ref={searchRef}
              items={aggregatedItems}
              supplierNama={selectedSupplier.nama}
              onSelectItem={onSelectAggregatedItem}
              onError={onSearchError}
              disabled={loadingItems}
              mobileCameraScan={{
                enabled: true,
                defaultMode: 'continuous',
                allowModeToggle: true,
                title: 'Scan QR Retur',
                subtitle: `Supplier: ${selectedSupplier.nama}`,
              }}
            />
          ) : (
            <SharedBarcodeSearch
              ref={searchRef}
              onItemSelected={onItemSelected}
              placeholder="Scan barcode atau ketik nama barang (Auto-detect supplier)..."
              icon="scan"
              mobileCameraScan={{
                enabled: true,
                defaultMode: 'single',
                allowModeToggle: false,
                title: 'Scan QR Retur Pembelian',
                subtitle: 'Auto-deteksi supplier dari QR barang',
              }}
            />
          )}
        </div>

        {!selectedSupplier && suppliers.some((s) => s.is_active !== false) && (
          <div className="flex items-center gap-2">
            <label
              htmlFor="manual-supplier-select"
              className="text-xs font-medium whitespace-nowrap text-neutral-500 dark:text-neutral-400"
            >
              Atau pilih manual:
            </label>
            <div className="w-56">
              <SelectInput
                id="manual-supplier-select"
                value=""
                onChange={(val) => {
                  const sup = suppliers.find((s) => s.id === val);
                  if (sup) onSelectSupplier(sup);
                }}
                options={suppliers
                  .filter((s) => s.is_active !== false)
                  .map((s) => ({ value: s.id, label: s.nama }))}
                placeholder="Pilih Supplier..."
                inputSize="md"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
