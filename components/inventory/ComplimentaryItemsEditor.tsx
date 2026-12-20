'use client';

import React, { useState, useEffect, useMemo, useId } from 'react';
import {
  IconAlertTriangle,
  IconGift,
  IconMinus,
  IconPlus,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { inventoryApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import type { InventoryItem, ComplimentaryChildSummary } from '@/types/inventory';

export interface DraftComplimentaryItem {
  child_inventory_id: string;
  qty: number;
  child: ComplimentaryChildSummary;
}

interface ComplimentaryItemsEditorProps {
  value: DraftComplimentaryItem[];
  onChange: (next: DraftComplimentaryItem[]) => void;
  excludeIds?: string[];
  disabled?: boolean;
  readOnly?: boolean;
}

const EMPTY_EXCLUDE_IDS: string[] = [];

export function ComplimentaryItemsEditor({
  value,
  onChange,
  excludeIds = EMPTY_EXCLUDE_IDS,
  disabled = false,
  readOnly = false,
}: ComplimentaryItemsEditorProps) {
  const searchInputId = useId();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<InventoryItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const excludeKey = excludeIds.join('\0');
  const valueIdsKey = value.map((item) => item.child_inventory_id).join('\0');

  const excludedSet = useMemo(() => {
    const s = new Set<string>(excludeKey ? excludeKey.split('\0') : []);
    if (valueIdsKey) {
      for (const id of valueIdsKey.split('\0')) s.add(id);
    }
    return s;
  }, [excludeKey, valueIdsKey]);

  useEffect(() => {
    if (readOnly || disabled) return;
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await inventoryApi.search(q, false);
        if (cancelled) return;
        const rows = (res.data || []).filter(
          (row) => !excludedSet.has(row.id) && !row.has_complimentary_items,
        );
        setSearchResults(rows.slice(0, 8));
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, excludedSet, readOnly, disabled]);

  const totalRetailValue = useMemo(
    () =>
      value.reduce(
        (sum, item) => sum + Number(item.child?.harga_jual || 0) * Math.max(1, item.qty),
        0,
      ),
    [value],
  );

  const handleAdd = (item: InventoryItem) => {
    if (excludedSet.has(item.id)) return;
    onChange([
      ...value,
      {
        child_inventory_id: item.id,
        qty: 1,
        child: {
          id: item.id,
          nama_barang: item.nama_barang,
          kode_barcode: item.kode_barcode || '',
          harga_jual: Number(item.harga_jual || 0),
          stok: item.stok ?? 0,
          is_discontinued: Boolean(item.is_discontinued),
        },
      },
    ]);
    setSearchQuery('');
    setSearchResults([]);
  };

  const handleUpdateQty = (childId: string, nextQty: number) => {
    const safeQty = Math.max(1, Math.floor(nextQty || 1));
    onChange(
      value.map((item) =>
        item.child_inventory_id === childId ? { ...item, qty: safeQty } : item,
      ),
    );
  };

  const handleRemove = (childId: string) => {
    onChange(value.filter((item) => item.child_inventory_id !== childId));
  };

  return (
    <div className="space-y-3">
      {!readOnly && (
        <div className="space-y-1.5">
          <label
            htmlFor={searchInputId}
            className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
          >
            Tambah Barang Pelengkap (mis. Baterai AA / AAA)
          </label>
          <div className="relative">
            <IconSearch
              size={15}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <input
              id={searchInputId}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ketik minimal 2 huruf nama / barcode barang..."
              disabled={disabled}
              className="w-full rounded-xl border border-neutral-200 bg-white py-2 pr-8 pl-9 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:placeholder:text-neutral-500"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Hapus pencarian barang pelengkap"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                }}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
              >
                <IconX size={14} />
              </button>
            )}
          </div>

          {searchQuery.trim().length >= 2 && (
            <div className="max-h-44 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-1.5 shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
              {isSearching ? (
                <p className="px-3 py-2 text-xs text-neutral-500 dark:text-neutral-400">
                  Mencari barang...
                </p>
              ) : searchResults.length === 0 ? (
                <p className="px-3 py-2 text-xs text-neutral-500 dark:text-neutral-400">
                  Tidak ada barang yang cocok (barang nonaktif atau yang sudah punya pelengkap disembunyikan).
                </p>
              ) : (
                <div className="space-y-0.5">
                  {searchResults.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleAdd(item)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:hover:bg-emerald-950/30"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-neutral-900 dark:text-neutral-100">
                          {item.nama_barang}
                        </p>
                        <p className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                          {item.kode_barcode || '-'} • Stok: {item.stok ?? 0}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[11px] font-medium text-neutral-700 tabular-nums dark:text-neutral-300">
                          {formatCurrency(item.harga_jual || 0)}
                        </span>
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                          <IconPlus size={14} />
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {value.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-200 bg-white/60 px-3 py-4 text-center text-xs text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950/30 dark:text-neutral-400">
          <IconGift size={16} className="shrink-0 opacity-60" aria-hidden="true" />
          <span>Belum ada item pelengkap gratis yang dipasang.</span>
        </div>
      ) : (
        <div className="space-y-2">
          {value.map((item) => {
            const isChildDiscontinued = Boolean(item.child?.is_discontinued);
            return (
              <div
                key={item.child_inventory_id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  isChildDiscontinued
                    ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800/70 dark:bg-amber-950/30'
                    : 'border-neutral-200/80 bg-white dark:border-neutral-800 dark:bg-neutral-900/80'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-semibold text-neutral-900 dark:text-neutral-100">
                      {item.child?.nama_barang || 'Barang Pelengkap'}
                    </span>
                    {isChildDiscontinued && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                        <IconAlertTriangle size={11} aria-hidden="true" />
                        Discontinued — harap ganti
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                    {item.child?.kode_barcode || '-'} • Harga normal:{' '}
                    {formatCurrency(item.child?.harga_jual || 0)} • Stok: {item.child?.stok ?? 0}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {readOnly ? (
                    <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 tabular-nums dark:bg-emerald-900/40 dark:text-emerald-300">
                      {item.qty} pcs
                    </span>
                  ) : (
                    <div className="flex items-center rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800">
                      <button
                        type="button"
                        disabled={disabled || item.qty <= 1}
                        aria-label={`Kurangi jumlah ${item.child?.nama_barang || 'pelengkap'}`}
                        onClick={() => handleUpdateQty(item.child_inventory_id, item.qty - 1)}
                        className="p-1.5 text-neutral-600 transition-colors hover:text-neutral-900 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-white"
                      >
                        <IconMinus size={13} />
                      </button>
                      <input
                        type="number"
                        min={1}
                        disabled={disabled}
                        aria-label={`Jumlah ${item.child?.nama_barang || 'pelengkap'}`}
                        value={item.qty}
                        onChange={(e) =>
                          handleUpdateQty(
                            item.child_inventory_id,
                            parseInt(e.target.value, 10) || 1,
                          )
                        }
                        className="w-10 bg-transparent text-center text-xs font-bold text-neutral-900 tabular-nums focus:outline-none dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={disabled}
                        aria-label={`Tambah jumlah ${item.child?.nama_barang || 'pelengkap'}`}
                        onClick={() => handleUpdateQty(item.child_inventory_id, item.qty + 1)}
                        className="p-1.5 text-neutral-600 transition-colors hover:text-neutral-900 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-white"
                      >
                        <IconPlus size={13} />
                      </button>
                    </div>
                  )}

                  {!readOnly && (
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`Hapus ${item.child?.nama_barang || 'item pelengkap'}`}
                      onClick={() => handleRemove(item.child_inventory_id)}
                      className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:outline-none dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                    >
                      <IconTrash size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <div className="flex items-center justify-between rounded-xl bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            <span className="font-medium">Total potongan gratis / 1 unit barang utama</span>
            <span className="font-mono font-bold tabular-nums">
              {formatCurrency(totalRetailValue)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
