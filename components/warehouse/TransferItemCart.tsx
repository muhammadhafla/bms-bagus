'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  IconX,
  IconTruckDelivery,
  IconAlertTriangle,
  IconMinus,
  IconPlus,
  IconChecks,
  IconNote,
} from '@tabler/icons-react';
import { TransferCartItem } from '@/lib/store/useTransferStore';

interface MobileQtyStepperProps {
  itemName: string;
  qty: number;
  maxQty: number;
  unit: string;
  onChange: (nextQty: number) => void;
}

function MobileQtyStepper({
  itemName,
  qty,
  maxQty,
  unit,
  onChange,
}: MobileQtyStepperProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(String(qty));

  const effectiveMax = Math.max(1, maxQty);
  const canDecrement = qty > 1;
  const canIncrement = maxQty > 0 && qty < maxQty;

  const commitValue = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      const fallback = Math.max(1, Math.min(effectiveMax, qty || 1));
      setDraft(String(fallback));
      if (qty !== fallback) {
        onChange(fallback);
      }
      return;
    }
    const clamped = maxQty > 0 ? Math.min(maxQty, parsed) : parsed;
    setDraft(String(clamped));
    onChange(clamped);
  };

  return (
    <div className="flex items-center gap-1.5">
      <div className="inline-flex items-center rounded-xl border border-neutral-200 bg-white shadow-xs dark:border-neutral-700 dark:bg-neutral-900">
        <button
          type="button"
          aria-label={`Kurangi qty ${itemName}`}
          disabled={!canDecrement}
          onClick={() => {
            const next = Math.max(1, qty - 1);
            setIsEditing(false);
            setDraft(String(next));
            onChange(next);
          }}
          className="flex h-11 w-11 items-center justify-center rounded-l-xl text-neutral-700 transition-colors hover:bg-neutral-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          <IconMinus size={18} stroke={2.2} aria-hidden="true" />
        </button>

        <input
          type="text"
          inputMode="numeric"
          enterKeyHint="done"
          aria-label={`Qty kirim ${itemName}`}
          value={isEditing ? draft : String(qty)}
          onFocus={(e) => {
            setDraft(String(qty));
            setIsEditing(true);
            e.target.select();
          }}
          onChange={(e) => {
            const digitsOnly = e.target.value.replace(/\D/g, '');
            if (digitsOnly === '') {
              setDraft('');
              return;
            }
            const parsed = parseInt(digitsOnly, 10);
            if (Number.isNaN(parsed)) return;
            const clamped = maxQty > 0 ? Math.max(1, Math.min(maxQty, parsed)) : Math.max(1, parsed);
            setDraft(String(clamped));
            onChange(clamped);
          }}
          onBlur={() => {
            setIsEditing(false);
            commitValue(draft);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            }
          }}
          className="h-11 w-14 border-x border-neutral-200 bg-transparent text-center text-base font-bold text-neutral-900 tabular-nums focus:bg-brand-50/40 focus:outline-none dark:border-neutral-700 dark:text-white dark:focus:bg-brand-950/30"
        />

        <button
          type="button"
          aria-label={`Tambah qty ${itemName}`}
          disabled={!canIncrement}
          onClick={() => {
            const next = Math.min(maxQty, qty + 1);
            setIsEditing(false);
            setDraft(String(next));
            onChange(next);
          }}
          className="flex h-11 w-11 items-center justify-center rounded-r-xl text-neutral-700 transition-colors hover:bg-neutral-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          <IconPlus size={18} stroke={2.2} aria-hidden="true" />
        </button>
      </div>
      <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
        {unit}
      </span>
    </div>
  );
}

interface TransferItemCartProps {
  items: TransferCartItem[];
  selectedIndex: number | null;
  editMode: 'qty' | 'catatan' | null;
  editValue: number | string;
  setSelectedIndex: (index: number | null) => void;
  setEditMode: (mode: 'qty' | 'catatan' | null) => void;
  setEditValue: (val: any) => void;
  handleEditSubmit: () => void;
  handleEditKeyDown: (e: React.KeyboardEvent<HTMLDivElement>, index: number) => void;
  removeItem: (inventory_id: string) => void;
  updateQty: (inventory_id: string, qty: number) => void;
  updateCatatan: (inventory_id: string, catatan: string) => void;
  selectedIds: Set<string>;
  onToggleSelectRow: (inventoryId: string, index: number, shiftKey: boolean) => void;
  onToggleSelectAll: () => void;
  highlightedItemId?: string | null;
  isMobileSelectionMode?: boolean;
  onToggleMobileSelectionMode?: () => void;
}

export const TransferItemCart = React.memo(function TransferItemCart({
  items,
  selectedIndex,
  editMode,
  editValue,
  setSelectedIndex,
  setEditMode,
  setEditValue,
  handleEditSubmit,
  handleEditKeyDown,
  removeItem,
  updateQty,
  updateCatatan,
  selectedIds,
  onToggleSelectRow,
  onToggleSelectAll,
  highlightedItemId,
  isMobileSelectionMode = false,
  onToggleMobileSelectionMode,
}: TransferItemCartProps) {
  const desktopSelectAllRef = useRef<HTMLInputElement>(null);
  const mobileSelectAllRef = useRef<HTMLInputElement>(null);
  const [expandedNoteIds, setExpandedNoteIds] = useState<Set<string>>(new Set());
  const noteInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const safeItems = Array.isArray(items) ? items : [];
  const allSelected =
    safeItems.length > 0 && safeItems.every((item) => selectedIds.has(item.inventory_id));
  const isIndeterminate =
    safeItems.length > 0 &&
    !allSelected &&
    safeItems.some((item) => selectedIds.has(item.inventory_id));

  useEffect(() => {
    if (desktopSelectAllRef.current) {
      desktopSelectAllRef.current.indeterminate = isIndeterminate;
    }
    if (mobileSelectAllRef.current) {
      mobileSelectAllRef.current.indeterminate = isIndeterminate;
    }
  }, [isIndeterminate]);

  if (safeItems.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-neutral-400">
        <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-[2rem] border-2 border-dashed border-neutral-200 bg-neutral-50/50 shadow-sm backdrop-blur-md sm:mb-6 sm:h-28 sm:w-28 dark:border-neutral-800 dark:bg-neutral-900/50">
          <IconTruckDelivery className="h-10 w-10 text-neutral-400 sm:h-12 sm:w-12" stroke={1.5} />
        </div>
        <h3 className="mb-2 text-center text-lg font-bold text-neutral-700 sm:text-xl dark:text-neutral-200">
          Belum Ada Barang yang Akan Dikirim
        </h3>
        <p className="max-w-xs text-center text-sm leading-relaxed text-neutral-500 sm:max-w-sm sm:text-base dark:text-neutral-400">
          Gunakan kolom pencarian di atas atau scan barcode untuk menambahkan barang ke surat jalan transfer.
        </p>
        <p className="mt-6 hidden rounded-xl border border-neutral-200/50 bg-neutral-100/80 px-4 py-2.5 text-xs text-neutral-400 sm:text-sm lg:block dark:border-neutral-800/50 dark:bg-neutral-900/80">
          <span className="font-semibold text-neutral-500 dark:text-neutral-300">Shortcut:</span>{' '}
          Tekan <kbd className="font-bold">F2</kbd> untuk Edit Qty, <kbd className="font-bold">F6</kbd> untuk Reset, <kbd className="font-bold">F9</kbd> untuk Simpan & Langsung Kirim.
        </p>
      </div>
    );
  }

  return (
    <div className="custom-scrollbar h-full overflow-x-auto overflow-y-auto">
      {/* Desktop Table View */}
      <table className="hidden w-full min-w-[850px] lg:table">
        <thead className="sticky top-0 z-10 border-b border-neutral-200/60 bg-white/95 backdrop-blur-xl dark:border-neutral-800/60 dark:bg-neutral-950/95">
          <tr>
            <th className="w-10 px-3 py-3.5 text-center">
              <input
                ref={desktopSelectAllRef}
                type="checkbox"
                checked={allSelected}
                onChange={onToggleSelectAll}
                aria-label="Pilih semua barang di keranjang"
                className="h-4 w-4 cursor-pointer rounded border-neutral-300 accent-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-neutral-600"
              />
            </th>
            <th className="w-12 px-4 py-3.5 text-left text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              #
            </th>
            <th className="w-36 px-4 py-3.5 text-left text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Barcode
            </th>
            <th className="px-4 py-3.5 text-left text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Nama Barang
            </th>
            <th className="w-28 px-4 py-3.5 text-left text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Lokasi Rak
            </th>
            <th className="w-32 px-4 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Stok Asal
            </th>
            <th className="w-36 px-4 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Qty Kirim
            </th>
            <th className="px-4 py-3.5 text-left text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Catatan Item
            </th>
            <th className="w-16 px-4 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Aksi
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60 text-sm">
          {safeItems.map((item, index) => {
            const isChecked = selectedIds.has(item.inventory_id);
            const isSelected = selectedIndex === index;
            const isHighlighted = highlightedItemId === item.inventory_id;
            const isExceeded = item.qty_kirim > item.stok_tersedia;

            return (
              <tr
                key={item.inventory_id}
                className={`transition-colors ${
                  isHighlighted
                    ? 'bg-amber-50/70 dark:bg-amber-950/30'
                    : isChecked
                    ? 'bg-brand-50/70 dark:bg-brand-950/30'
                    : isSelected
                    ? 'bg-brand-50/50 dark:bg-brand-900/20'
                    : 'hover:bg-neutral-50/60 dark:hover:bg-neutral-800/40'
                }`}
              >
                {/* Checkbox */}
                <td className="px-3 py-3 text-center">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => {}}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelectRow(item.inventory_id, index, e.shiftKey);
                    }}
                    aria-label={`Pilih ${item.nama_barang}`}
                    className="h-4 w-4 cursor-pointer rounded border-neutral-300 accent-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-neutral-600"
                  />
                </td>

                {/* # */}
                <td className="px-4 py-3 text-neutral-500 dark:text-neutral-400 font-mono text-xs">
                  {index + 1}
                </td>

                {/* Barcode */}
                <td className="px-4 py-3 font-mono text-xs text-neutral-700 dark:text-neutral-300">
                  {item.kode_barcode || '-'}
                </td>

                {/* Nama Barang */}
                <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">
                  <div className="flex items-center gap-2">
                    <span>{item.nama_barang}</span>
                    {isExceeded && (
                      <span className="flex items-center text-xs text-rose-500 font-normal">
                        <IconAlertTriangle className="h-4 w-4 mr-0.5" /> Stok asal kurang
                      </span>
                    )}
                  </div>
                </td>

                {/* Lokasi Rak */}
                <td className="px-4 py-3 text-xs text-neutral-500 dark:text-neutral-400">
                  {item.rak_lokasi ? (
                    <span className="rounded bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 font-mono">
                      {item.rak_lokasi}
                    </span>
                  ) : (
                    '-'
                  )}
                </td>

                {/* Stok Asal */}
                <td className="px-4 py-3 text-center">
                  <span
                    className={`font-semibold ${
                      item.stok_tersedia <= 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {item.stok_tersedia} {item.unit}
                  </span>
                </td>

                {/* Qty Kirim (Editable) */}
                <td className="px-4 py-3 text-center">
                  {isSelected && editMode === 'qty' ? (
                    <div
                      className="mx-auto w-24"
                      onKeyDownCapture={(e) => {
                        if (['Enter', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
                          handleEditKeyDown(e, index);
                        }
                      }}
                    >
                      <input
                        type="number"
                        min={1}
                        max={item.stok_tersedia}
                        value={editValue ?? ''}
                        onFocus={(e) => e.target.select()}
                        onKeyDown={(e) => {
                          if (['e', 'E', '+', '-'].includes(e.key)) {
                            e.preventDefault();
                          }
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '') {
                            setEditValue('');
                            return;
                          }
                          const parsed = parseInt(val, 10);
                          const num = isNaN(parsed)
                            ? 1
                            : Math.max(1, Math.min(item.stok_tersedia, parsed));
                          setEditValue(num);
                          if (e.target.value !== String(num)) {
                            e.target.value = String(num);
                          }
                        }}
                        onBlur={() => {
                          if (
                            editValue === '' ||
                            editValue === null ||
                            editValue === undefined
                          ) {
                            setEditValue(item.qty_kirim);
                          }
                          handleEditSubmit();
                        }}
                        className="w-full rounded-lg border border-brand-500 bg-white px-2.5 py-1 text-center font-bold text-neutral-900 shadow-sm outline-none dark:border-brand-400 dark:bg-neutral-900 dark:text-white"
                        autoFocus
                      />
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setSelectedIndex(index);
                        setEditMode('qty');
                        setEditValue(item.qty_kirim);
                      }}
                      className="inline-flex items-center justify-center min-w-[4.5rem] rounded-lg border border-transparent bg-neutral-100/80 px-3 py-1 font-bold text-neutral-900 transition-colors hover:border-neutral-300 hover:bg-white dark:bg-neutral-800 dark:text-white dark:hover:border-neutral-700"
                    >
                      {item.qty_kirim} {item.unit}
                    </button>
                  )}
                </td>

                {/* Catatan Item (Editable) */}
                <td className="px-4 py-3">
                  {isSelected && editMode === 'catatan' ? (
                    <div
                      onKeyDownCapture={(e) => {
                        if (['Enter', 'Tab'].includes(e.key)) {
                          handleEditKeyDown(e, index);
                        }
                      }}
                    >
                      <input
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={handleEditSubmit}
                        placeholder="Catatan kondisi / kardus..."
                        className="w-full rounded-lg border border-brand-500 bg-white px-2.5 py-1 text-xs text-neutral-900 shadow-sm outline-none dark:border-brand-400 dark:bg-neutral-900 dark:text-white"
                        autoFocus
                      />
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setSelectedIndex(index);
                        setEditMode('catatan');
                        setEditValue(item.catatan || '');
                      }}
                      className="w-full text-left rounded-lg border border-transparent px-2.5 py-1 text-xs text-neutral-600 transition-colors hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800 truncate"
                    >
                      {item.catatan || <span className="text-neutral-400 italic">Tambah catatan...</span>}
                    </button>
                  )}
                </td>

                {/* Aksi */}
                <td className="px-4 py-3 text-center">
                  <button
                    onClick={() => removeItem(item.inventory_id)}
                    className="rounded-xl p-1.5 text-neutral-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/30 dark:hover:text-rose-400"
                    title="Hapus dari daftar kirim"
                  >
                    <IconX size={18} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Mobile Card Layout */}
      <div className="block space-y-3 p-3 sm:p-4 lg:hidden">
        {isMobileSelectionMode ? (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-brand-200/80 bg-brand-50/70 px-3 py-2 text-xs font-semibold text-brand-900 dark:border-brand-800/70 dark:bg-brand-950/40 dark:text-brand-100">
            <label className="flex min-h-9 cursor-pointer items-center gap-2.5">
              <input
                ref={mobileSelectAllRef}
                type="checkbox"
                checked={allSelected}
                onChange={onToggleSelectAll}
                aria-label="Pilih semua barang di keranjang"
                className="h-4.5 w-4.5 cursor-pointer rounded border-neutral-300 accent-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-neutral-600"
              />
              <span>Pilih Semua ({safeItems.length})</span>
            </label>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-brand-700 dark:text-brand-300">
                {selectedIds.size} dipilih
              </span>
              {onToggleMobileSelectionMode && (
                <button
                  type="button"
                  onClick={onToggleMobileSelectionMode}
                  className="min-h-9 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-neutral-800 shadow-2xs transition-colors hover:bg-neutral-100 active:scale-95 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
                >
                  Selesai
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-2xl border border-neutral-200/70 bg-white/80 px-3.5 py-2 text-xs font-semibold text-neutral-700 dark:border-neutral-800/70 dark:bg-neutral-900/70 dark:text-neutral-200">
            <span>{safeItems.length} Macam Barang</span>
            {onToggleMobileSelectionMode && (
              <button
                type="button"
                onClick={onToggleMobileSelectionMode}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs font-bold text-neutral-700 shadow-2xs transition-colors hover:bg-neutral-50 active:scale-95 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              >
                <IconChecks size={15} aria-hidden="true" />
                <span>Pilih</span>
              </button>
            )}
          </div>
        )}

        {safeItems.map((item, index) => {
          const isChecked = selectedIds.has(item.inventory_id);
          const isHighlighted = highlightedItemId === item.inventory_id;
          const isExceeded = item.qty_kirim > item.stok_tersedia;
          const isNoteVisible =
            Boolean(item.catatan && item.catatan.length > 0) ||
            expandedNoteIds.has(item.inventory_id);

          return (
            <div
              key={item.inventory_id}
              className={`relative rounded-2xl border p-3.5 shadow-sm transition-all sm:p-4 ${
                isHighlighted
                  ? 'border-amber-400 bg-amber-50/40 dark:border-amber-800 dark:bg-amber-950/20'
                  : isChecked && isMobileSelectionMode
                  ? 'border-brand-400/80 bg-brand-50/50 dark:border-brand-700 dark:bg-brand-950/30'
                  : 'border-neutral-200/60 bg-white/75 backdrop-blur-md dark:border-neutral-800/60 dark:bg-neutral-900/70'
              }`}
            >
              <button
                type="button"
                aria-label={`Hapus ${item.nama_barang}`}
                onClick={() => removeItem(item.inventory_id)}
                className="btn-press absolute top-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-xl text-neutral-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/30 dark:hover:text-rose-400"
              >
                <IconX size={18} aria-hidden="true" />
              </button>

              <div className="mb-3 flex items-start gap-2.5 pr-10">
                {isMobileSelectionMode && (
                  <label className="flex min-h-9 min-w-9 -ml-1.5 -mt-1 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => {}}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSelectRow(item.inventory_id, index, e.shiftKey);
                      }}
                      aria-label={`Pilih ${item.nama_barang}`}
                      className="h-4.5 w-4.5 shrink-0 cursor-pointer rounded border-neutral-300 accent-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-neutral-600"
                    />
                  </label>
                )}
                <div
                  className={`min-w-0 flex-1 ${isMobileSelectionMode ? 'cursor-pointer' : ''}`}
                  onClick={
                    isMobileSelectionMode
                      ? (e) => onToggleSelectRow(item.inventory_id, index, e.shiftKey)
                      : undefined
                  }
                >
                  <h4 className="text-base leading-snug font-bold text-neutral-900 dark:text-white">
                    {item.nama_barang}
                  </h4>
                  <p className="mt-0.5 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                    {item.kode_barcode || 'Tanpa barcode'}
                    {item.rak_lokasi ? ` • Rak: ${item.rak_lokasi}` : ''}
                  </p>
                </div>
              </div>

              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
                <div>
                  <span className="block text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                    Stok Asal
                  </span>
                  <span
                    className={`text-sm font-bold tabular-nums ${
                      item.stok_tersedia <= 0 || isExceeded
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {item.stok_tersedia} {item.unit}
                  </span>
                </div>

                <div>
                  <span className="mb-1 block text-[11px] font-medium text-neutral-500 dark:text-neutral-400 sm:text-right">
                    Qty Kirim
                  </span>
                  <MobileQtyStepper
                    itemName={item.nama_barang}
                    qty={item.qty_kirim}
                    maxQty={item.stok_tersedia}
                    unit={item.unit}
                    onChange={(nextQty) => updateQty(item.inventory_id, nextQty)}
                  />
                </div>
              </div>

              <div>
                {isNoteVisible ? (
                  <div className="relative">
                    <input
                      ref={(el) => {
                        noteInputRefs.current[item.inventory_id] = el;
                      }}
                      type="text"
                      value={item.catatan || ''}
                      onChange={(e) => updateCatatan(item.inventory_id, e.target.value)}
                      onBlur={(e) => {
                        if (!e.target.value.trim()) {
                          setExpandedNoteIds((prev) => {
                            if (!prev.has(item.inventory_id)) return prev;
                            const next = new Set(prev);
                            next.delete(item.inventory_id);
                            return next;
                          });
                        }
                      }}
                      placeholder="Catatan kondisi / kardus..."
                      aria-label={`Catatan ${item.nama_barang}`}
                      className="min-h-10 w-full rounded-xl border border-neutral-200 bg-neutral-50/70 px-3 py-2 text-sm text-neutral-800 placeholder-neutral-400 focus:border-brand-500 focus:bg-white focus:outline-none dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-200 dark:focus:bg-neutral-900"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedNoteIds((prev) => new Set(prev).add(item.inventory_id));
                      setTimeout(() => {
                        noteInputRefs.current[item.inventory_id]?.focus();
                      }, 0);
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-1 py-1 text-xs font-medium text-neutral-500 transition-colors hover:text-brand-600 dark:text-neutral-400 dark:hover:text-brand-400"
                  >
                    <IconNote size={14} aria-hidden="true" />
                    <span>+ Tambah catatan</span>
                  </button>
                )}
              </div>

              {isExceeded && (
                <div className="mt-2 flex items-center text-xs font-medium text-rose-600 dark:text-rose-400">
                  <IconAlertTriangle className="mr-1 h-4 w-4 shrink-0" aria-hidden="true" />
                  Qty melebihi stok yang tersedia di gudang asal!
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});
