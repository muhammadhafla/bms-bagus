'use client';

import React, { useEffect, useState } from 'react';
import { IconSearch } from '@tabler/icons-react';
import { supabase } from '@/lib/supabase';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { SAMPLE_DATA_PRESETS, type LabelSampleItem } from '@/lib/label-template/schema';
import { resolveLabelPrice } from '@/lib/utils/label-pricing';

interface InventoryLookupRow {
  id: string;
  nama_barang: string;
  kode_barcode: string | null;
  harga_jual: number;
  diskon: number | null;
}

export interface PreviewDataPickerProps {
  sample: LabelSampleItem;
  onChange: (next: LabelSampleItem) => void;
}

export function PreviewDataPicker({ sample, onChange }: PreviewDataPickerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebouncedValue(searchQuery, 250);
  const [results, setResults] = useState<InventoryLookupRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  useEffect(() => {
    const q = debouncedQuery.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    let active = true;
    const runSearch = async () => {
      setSearching(true);
      try {
        const escaped = q.replace(/[%_]/g, '');
        const { data, error } = await supabase
          .from('inventory')
          .select('id, nama_barang, kode_barcode, harga_jual, diskon')
          .or(`nama_barang.ilike.%${escaped}%,kode_barcode.ilike.%${escaped}%`)
          .limit(10);

        if (!active) return;
        if (error) {
          setResults([]);
        } else {
          setResults((data ?? []) as InventoryLookupRow[]);
        }
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setSearching(false);
      }
    };

    void runSearch();
    return () => {
      active = false;
    };
  }, [debouncedQuery]);

  const handlePickInventory = (row: InventoryLookupRow) => {
    const { finalPrice } = resolveLabelPrice(row);
    const formattedPrice = new Intl.NumberFormat('id-ID').format(finalPrice);
    onChange({
      nama_barang: row.nama_barang,
      harga_jual: formattedPrice,
      kode_barcode: row.kode_barcode || '12345678',
    });
    setSearchQuery('');
    setShowDropdown(false);
  };

  return (
    <div className="space-y-2 rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
          Data Uji Preview
        </span>
        <div className="flex flex-wrap gap-1">
          {SAMPLE_DATA_PRESETS.map((preset) => {
            const active =
              sample.nama_barang === preset.item.nama_barang &&
              sample.harga_jual === preset.item.harga_jual &&
              sample.kode_barcode === preset.item.kode_barcode;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange(preset.item)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                  active
                    ? 'bg-brand-600 text-white'
                    : 'bg-white text-neutral-600 ring-1 ring-neutral-200 hover:bg-neutral-100 dark:bg-neutral-800 dark:text-neutral-300 dark:ring-neutral-700'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Real inventory search */}
      <div className="relative">
        <IconSearch
          size={14}
          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-neutral-400"
        />
        <input
          type="search"
          value={searchQuery}
          onFocus={() => setShowDropdown(true)}
          onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setShowDropdown(true);
          }}
          placeholder="Cari barang real dari inventory (min. 2 huruf)..."
          aria-label="Cari barang real dari inventory untuk uji preview"
          className="w-full rounded-lg border border-neutral-200 bg-white py-1.5 pr-3 pl-8 text-xs text-neutral-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
        />

        {showDropdown && debouncedQuery.trim().length >= 2 && (
          <div className="absolute right-0 left-0 z-30 mt-1 max-h-48 overflow-y-auto rounded-xl border border-neutral-200 bg-white shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
            {searching ? (
              <div className="p-2.5 text-center text-xs text-neutral-500">Mencari...</div>
            ) : results.length === 0 ? (
              <div className="p-2.5 text-center text-xs text-neutral-500">
                Barang tidak ditemukan
              </div>
            ) : (
              results.map((row) => {
                const { finalPrice } = resolveLabelPrice(row);
                return (
                  <button
                    key={row.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handlePickInventory(row)}
                    className="flex w-full items-center justify-between gap-2 border-b border-neutral-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-brand-50/60 dark:border-neutral-800 dark:hover:bg-neutral-800"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-neutral-900 dark:text-white">
                        {row.nama_barang}
                      </div>
                      <div className="font-mono text-[10px] text-neutral-500">
                        {row.kode_barcode || 'Tanpa barcode'}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-neutral-700 tabular-nums dark:text-neutral-200">
                      Rp {new Intl.NumberFormat('id-ID').format(finalPrice)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Custom manual inputs */}
      <div className="grid grid-cols-3 gap-1.5">
        <input
          type="text"
          aria-label="Contoh nama barang"
          value={sample.nama_barang}
          onChange={(e) => onChange({ ...sample, nama_barang: e.target.value })}
          placeholder="Nama barang"
          className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
        />
        <input
          type="text"
          aria-label="Contoh harga jual"
          value={sample.harga_jual}
          onChange={(e) => onChange({ ...sample, harga_jual: e.target.value })}
          placeholder="Harga (mis. 15.000)"
          className="rounded-lg border border-neutral-200 bg-white px-2 py-1 font-mono text-xs text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
        />
        <input
          type="text"
          aria-label="Contoh kode barcode"
          value={sample.kode_barcode}
          onChange={(e) => onChange({ ...sample, kode_barcode: e.target.value })}
          placeholder="Barcode"
          className="rounded-lg border border-neutral-200 bg-white px-2 py-1 font-mono text-xs text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
        />
      </div>
    </div>
  );
}
