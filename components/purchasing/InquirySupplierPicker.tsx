'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconHistory,
  IconSearch,
  IconStarFilled,
  IconTag,
  IconX,
} from '@tabler/icons-react';
import { Drawer } from 'vaul';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useBackButtonGuard } from '@/hooks/useBackButtonGuard';
import { formatCurrency, formatDateWIB } from '@/lib/utils';
import { isPriceStale } from '@/lib/utils/inquiry';
import type { Supplier } from '@/lib/api/supplier';
import type { ItemSupplierHistory } from '@/types/inquiry';

export interface InquirySupplierPickerProps {
  selectedIds: string[];
  history: ItemSupplierHistory[];
  allSuppliers: Supplier[];
  onChange: (nextIds: string[]) => void;
  onOpenHistory?: () => void;
  disabled?: boolean;
}

export function InquirySupplierPicker({
  selectedIds,
  history,
  allSuppliers,
  onChange,
  onOpenHistory,
  disabled = false,
}: InquirySupplierPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerBtnRef = useRef<HTMLButtonElement>(null);
  const isDesktop = useMediaQuery('(min-width: 640px)');

  useBackButtonGuard(!isDesktop && isOpen, {
    onBack: () => {
      setIsOpen(false);
      return 'close';
    },
  });

  const handleToggleOpen = () => {
    if (disabled) return;
    if (!isOpen && containerRef.current && typeof window !== 'undefined') {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 320 && rect.top > spaceBelow);
    }
    setIsOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!isOpen || !isDesktop) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
        triggerBtnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, isDesktop]);

  const supplierMap = useMemo(() => {
    const map = new Map<string, { id: string; nama: string }>();
    for (const s of allSuppliers) {
      map.set(s.id, { id: s.id, nama: s.nama });
    }
    for (const h of history) {
      if (!map.has(h.supplier_id)) {
        map.set(h.supplier_id, { id: h.supplier_id, nama: h.supplier_nama });
      }
    }
    return map;
  }, [allSuppliers, history]);

  const historyMap = useMemo(() => {
    const map = new Map<string, ItemSupplierHistory>();
    for (const h of history) {
      map.set(h.supplier_id, h);
    }
    return map;
  }, [history]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return history;
    return history.filter((h) => h.supplier_nama.toLowerCase().includes(q));
  }, [history, search]);

  const otherSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSuppliers
      .filter((s) => !historyMap.has(s.id))
      .filter((s) => !q || s.nama.toLowerCase().includes(q));
  }, [allSuppliers, historyMap, search]);

  const toggleSupplier = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const renderPanelContent = () => (
    <div className="flex max-h-[65vh] flex-col">
      <div className="border-b border-neutral-100 p-2.5 dark:border-neutral-800">
        <div className="relative">
          <IconSearch
            size={14}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Cari supplier"
            placeholder="Cari supplier..."
            className="w-full rounded-lg border border-neutral-200 bg-neutral-50 py-1.5 pr-3 pl-8 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
          />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-neutral-500 dark:text-neutral-400">
            Centang &gt;1 untuk banding harga
          </span>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="font-medium text-rose-600 hover:underline dark:text-rose-400"
            >
              Kosongkan (Umum)
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-1.5">
        {filteredHistory.length > 0 && (
          <div className="mb-2">
            <div className="px-2 py-1 text-[10px] font-semibold tracking-wide text-neutral-400 uppercase">
              Riwayat Pembelian
            </div>
            <div className="space-y-1">
              {filteredHistory.map((h) => {
                const checked = selectedIds.includes(h.supplier_id);
                const stale = isPriceStale(h.last_tanggal, 90);
                return (
                  <button
                    key={h.supplier_id}
                    type="button"
                    onClick={() => toggleSupplier(h.supplier_id)}
                    className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                      checked
                        ? 'bg-brand-50 text-brand-900 dark:bg-brand-950/50 dark:text-brand-100'
                        : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? 'border-brand-600 bg-brand-600 text-white'
                          : 'border-neutral-300 dark:border-neutral-600'
                      }`}
                    >
                      {checked && <IconCheck size={12} stroke={3} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold">{h.supplier_nama}</span>
                        {h.is_recommended && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                            <IconStarFilled size={9} /> Rek.
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                        <span
                          className={`font-semibold ${
                            stale
                              ? 'text-neutral-400 dark:text-neutral-500'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {formatCurrency(h.last_harga_final)}
                        </span>
                        <span className={stale ? 'text-amber-600 dark:text-amber-400' : 'text-neutral-500'}>
                          {formatDateWIB(h.last_tanggal, {
                            day: '2-digit',
                            month: 'short',
                            year: '2-digit',
                          })}
                          {stale ? ' • Lama' : ''}
                        </span>
                        {h.has_global_discount && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] text-sky-600 dark:text-sky-400"
                            title="Transaksi dulu memiliki diskon global faktur"
                          >
                            <IconTag size={10} /> Diskon Nota
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {otherSuppliers.length > 0 && (
          <div>
            <div className="px-2 py-1 text-[10px] font-semibold tracking-wide text-neutral-400 uppercase">
              Supplier Lain
            </div>
            <div className="space-y-0.5">
              {otherSuppliers.map((s) => {
                const checked = selectedIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleSupplier(s.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                      checked
                        ? 'bg-brand-50 text-brand-900 dark:bg-brand-950/50 dark:text-brand-100'
                        : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? 'border-brand-600 bg-brand-600 text-white'
                          : 'border-neutral-300 dark:border-neutral-600'
                      }`}
                    >
                      {checked && <IconCheck size={12} stroke={3} />}
                    </span>
                    <span className="truncate font-medium">{s.nama}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {filteredHistory.length === 0 && otherSuppliers.length === 0 && (
          <div className="px-3 py-6 text-center text-xs text-neutral-500">
            Supplier tidak ditemukan
          </div>
        )}
      </div>

      {onOpenHistory && (
        <div className="border-t border-neutral-100 p-2 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onOpenHistory();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-neutral-100 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            <IconHistory size={14} /> Lihat Detail Riwayat Harga
          </button>
        </div>
      )}
    </div>
  );

  const renderTriggerChips = () => {
    if (selectedIds.length === 0) {
      return (
        <button
          ref={triggerBtnRef}
          type="button"
          disabled={disabled}
          onClick={handleToggleOpen}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          className="focus-visible:ring-brand-500 w-full rounded-md py-0.5 text-left text-xs text-accent-amber-700 outline-none focus-visible:ring-2 dark:text-accent-amber-300"
        >
          Daftar Umum (Belum dipilih)
        </button>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-1">
        {selectedIds.slice(0, 2).map((id) => {
          const h = historyMap.get(id);
          const name = supplierMap.get(id)?.nama || 'Supplier';
          const stale = h ? isPriceStale(h.last_tanggal, 90) : false;
          return (
            <span
              key={id}
              className="inline-flex max-w-[165px] items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-medium text-brand-800 dark:bg-brand-950/60 dark:text-brand-200"
            >
              <button
                type="button"
                disabled={disabled}
                onClick={handleToggleOpen}
                className="inline-flex min-w-0 items-center gap-1 text-left outline-none focus-visible:underline"
              >
                {h?.is_recommended && (
                  <IconStarFilled size={9} className="shrink-0 text-amber-500" aria-hidden="true" />
                )}
                <span className="truncate">{name}</span>
                {h && (
                  <span className={`shrink-0 text-[10px] ${stale ? 'text-amber-600' : 'opacity-75'}`}>
                    {formatCurrency(h.last_harga_final).replace('Rp', '').trim()}
                  </span>
                )}
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggleSupplier(id)}
                className="focus-visible:ring-brand-500 rounded p-0.5 transition-colors hover:bg-brand-200/70 focus-visible:ring-1 focus-visible:outline-none dark:hover:bg-brand-800/70"
                aria-label={`Hapus ${name}`}
              >
                <IconX size={10} aria-hidden="true" />
              </button>
            </span>
          );
        })}
        {selectedIds.length > 2 && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleToggleOpen}
            className="rounded-md bg-neutral-200 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-700 hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-200"
          >
            +{selectedIds.length - 2}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="relative" ref={containerRef}>
      <div
        className={`flex min-h-[36px] w-full items-center justify-between gap-1.5 rounded-xl border bg-white px-2.5 py-1 text-xs transition-colors dark:bg-neutral-900 ${
          selectedIds.length === 0
            ? 'border-accent-amber-300/80 hover:border-accent-amber-400 dark:border-accent-amber-800/70'
            : 'border-neutral-200 hover:border-brand-400 dark:border-neutral-700'
        } ${disabled ? 'opacity-50' : ''}`}
      >
        <div className="min-w-0 flex-1">{renderTriggerChips()}</div>
        <button
          ref={selectedIds.length > 0 ? triggerBtnRef : undefined}
          type="button"
          disabled={disabled}
          onClick={handleToggleOpen}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-label="Pilih supplier"
          className="focus-visible:ring-brand-500 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:ring-2 focus-visible:outline-none dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
        >
          <IconChevronDown
            size={14}
            aria-hidden="true"
            className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {isDesktop && isOpen && (
        <div
          className={`absolute right-0 z-40 w-80 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900 ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {renderPanelContent()}
        </div>
      )}

      {!isDesktop && (
        <Drawer.Root open={isOpen} onOpenChange={setIsOpen}>
          <Drawer.Portal>
            <Drawer.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs" />
            <Drawer.Content className="fixed right-0 bottom-0 left-0 z-50 rounded-t-2xl bg-white pb-6 outline-none dark:bg-neutral-900">
              <div className="mx-auto mt-2.5 mb-2 h-1.5 w-10 rounded-full bg-neutral-300 dark:bg-neutral-700" />
              <Drawer.Title className="px-4 pb-2 text-sm font-semibold text-neutral-900 dark:text-white">
                Pilih Supplier
              </Drawer.Title>
              {renderPanelContent()}
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      )}
    </div>
  );
}
