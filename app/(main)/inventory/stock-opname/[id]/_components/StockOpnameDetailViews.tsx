'use client';

import React from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconDeviceFloppy,
  IconLoader2,
  IconMinus,
  IconPlus,
  IconSearch,
  IconSend,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import type { StockOpnameItem, UncountedOpnameSummary } from '@/lib/api/stockOpname';
import SelectInput from '@/components/ui/SelectInput';
import { Button, Modal } from '@/components/ui';
import { RoleGuard } from '@/components/role';

export type UIStockOpnameItem = Omit<StockOpnameItem, 'physical_stock'> & {
  physical_stock: number | string;
};

export interface OpnameReasonOption {
  value: string;
  label: string;
}

type UpdateItemFn = (itemId: string, field: string, value: string | number | null) => void;

function handlePhysQtyChange(
  e: React.ChangeEvent<HTMLInputElement>,
  itemId: string,
  updateItem: UpdateItemFn,
) {
  const val = e.target.value;
  if (val === '') {
    updateItem(itemId, 'physical_stock', '');
    return;
  }
  const parsed = parseInt(val, 10);
  const num = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
  updateItem(itemId, 'physical_stock', num);
  if (e.target.value !== String(num)) {
    e.target.value = String(num);
  }
}

function handlePhysQtyBlur(
  e: React.FocusEvent<HTMLInputElement>,
  item: UIStockOpnameItem,
  updateItem: UpdateItemFn,
) {
  if (
    item.physical_stock === '' ||
    item.physical_stock === null ||
    item.physical_stock === undefined
  ) {
    updateItem(item.id, 'physical_stock', 0);
    e.target.value = '0';
  } else {
    const num = Math.max(0, Number(item.physical_stock) || 0);
    updateItem(item.id, 'physical_stock', num);
    e.target.value = String(num);
  }
}

interface StockOpnameMobileListProps {
  items: UIStockOpnameItem[];
  filteredItems: UIStockOpnameItem[];
  isEditable: boolean;
  isMobileSelectionMode: boolean;
  setIsMobileSelectionMode: (val: boolean) => void;
  selectAllMobileRef: React.RefObject<HTMLInputElement | null>;
  allVisibleSelected: boolean;
  toggleSelectAllVisible: () => void;
  selectedIds: Set<string>;
  toggleSelectItem: (id: string) => void;
  clearSelection: () => void;
  searchFilter: string;
  setSearchFilter: (val: string) => void;
  showMobileInListSearch: boolean;
  setShowMobileInListSearch: React.Dispatch<React.SetStateAction<boolean>>;
  expandedNoteIds: Set<string>;
  toggleNoteExpanded: (id: string) => void;
  reasonOptions: OpnameReasonOption[];
  updateItem: UpdateItemFn;
  onDeleteItem: (item: UIStockOpnameItem) => void;
}

export function StockOpnameMobileList({
  items,
  filteredItems,
  isEditable,
  isMobileSelectionMode,
  setIsMobileSelectionMode,
  selectAllMobileRef,
  allVisibleSelected,
  toggleSelectAllVisible,
  selectedIds,
  toggleSelectItem,
  clearSelection,
  searchFilter,
  setSearchFilter,
  showMobileInListSearch,
  setShowMobileInListSearch,
  expandedNoteIds,
  toggleNoteExpanded,
  reasonOptions,
  updateItem,
  onDeleteItem,
}: StockOpnameMobileListProps) {
  return (
    <div className="block space-y-3 lg:hidden">
      {items.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5">
            {isEditable && isMobileSelectionMode ? (
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                <input
                  ref={selectAllMobileRef}
                  type="checkbox"
                  aria-label="Pilih semua barang"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
                />
                <span>Pilih Semua ({filteredItems.length})</span>
              </label>
            ) : (
              <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                {filteredItems.length === items.length
                  ? `${items.length} barang`
                  : `${filteredItems.length} dari ${items.length} barang`}
              </span>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Cari di dalam daftar"
                aria-expanded={showMobileInListSearch || searchFilter !== ''}
                onClick={() => {
                  if (showMobileInListSearch && searchFilter === '') {
                    setShowMobileInListSearch(false);
                  } else {
                    setShowMobileInListSearch((prev) => !prev);
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  showMobileInListSearch || searchFilter
                    ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-300'
                    : 'border-neutral-200 bg-white/80 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900/80 dark:text-neutral-300'
                }`}
              >
                <IconSearch size={14} />
                <span>Cari</span>
              </button>

              {isEditable && filteredItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (isMobileSelectionMode) {
                      clearSelection();
                    } else {
                      setIsMobileSelectionMode(true);
                    }
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    isMobileSelectionMode
                      ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-300'
                      : 'border-neutral-200 bg-white/80 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900/80 dark:text-neutral-300'
                  }`}
                >
                  {isMobileSelectionMode ? 'Selesai' : 'Pilih'}
                </button>
              )}
            </div>
          </div>

          {(showMobileInListSearch || searchFilter !== '') && (
            <div className="relative">
              <div className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400">
                <IconSearch size={16} />
              </div>
              <input
                type="text"
                placeholder="Cari di dalam daftar..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="focus:ring-brand-500 w-full rounded-xl border border-neutral-200 bg-white py-2 pr-8 pl-9 text-sm focus:ring-2 focus:outline-none focus:ring-inset dark:border-neutral-700 dark:bg-neutral-900"
              />
              {searchFilter && (
                <button
                  type="button"
                  aria-label="Hapus pencarian daftar"
                  onClick={() => setSearchFilter('')}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                >
                  <IconX size={14} />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {filteredItems.map((item, index) => {
        const isSelected = selectedIds.has(item.id);
        const hasReasonOrNote = Boolean(item.reason || item.note);
        const isNoteExpanded = expandedNoteIds.has(item.id) || hasReasonOrNote;
        const reasonLabel = item.reason
          ? reasonOptions.find((opt) => opt.value === item.reason)?.label || item.reason
          : null;
        const itemDisplayName = item.inventory?.nama_barang || item.inventory_id;
        return (
          <div
            key={item.id}
            className={`relative rounded-2xl border border-neutral-200/60 bg-white/70 p-3.5 shadow-sm backdrop-blur-md transition-colors dark:border-neutral-800/60 dark:bg-neutral-900/60 ${
              index >= 12
                ? '[content-visibility:auto] [contain-intrinsic-block-size:auto_12rem] '
                : ''
            }${isSelected ? 'ring-brand-400/70 bg-brand-50/30 dark:bg-brand-950/20 ring-1' : ''}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2.5">
                {isEditable && isMobileSelectionMode && (
                  <input
                    type="checkbox"
                    aria-label={`Pilih ${itemDisplayName}`}
                    checked={isSelected}
                    onChange={() => toggleSelectItem(item.id)}
                    className="text-brand-600 focus:ring-brand-500 mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
                  />
                )}
                <div className="min-w-0">
                  <div className="leading-snug font-bold text-neutral-900 dark:text-neutral-100">
                    {itemDisplayName}
                  </div>
                  {item.inventory?.kode_barcode && (
                    <div className="mt-0.5 font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                      {item.inventory.kode_barcode}
                    </div>
                  )}
                </div>
              </div>
              {isEditable && (
                <button
                  type="button"
                  aria-label={`Hapus ${itemDisplayName}`}
                  onClick={() => onDeleteItem(item)}
                  className="shrink-0 rounded-lg p-1.5 text-rose-500 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-900/20"
                >
                  <IconTrash size={16} />
                </button>
              )}
            </div>

            <div className="mt-3 grid grid-cols-[1fr_auto] items-stretch gap-2.5">
              <div className="flex items-center justify-between rounded-xl border border-neutral-200/60 bg-neutral-50/80 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-800/50">
                <div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Stok Sistem
                  </div>
                  <div className="font-mono text-base font-semibold text-neutral-900 dark:text-neutral-100">
                    {item.system_stock}
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold ${
                    item.difference > 0
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                      : item.difference < 0
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400'
                        : 'bg-neutral-200/70 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  {item.difference > 0 ? `+${item.difference}` : item.difference}
                </span>
              </div>

              <div className="border-brand-200/70 bg-brand-50/70 dark:border-brand-900/40 dark:bg-brand-950/20 flex flex-col justify-center rounded-xl border px-2.5 py-1.5">
                <span className="text-brand-600 dark:text-brand-400 mb-1 text-[11px] font-medium">
                  Stok Fisik
                </span>
                <div className="flex items-center gap-1.5">
                  {isEditable && (
                    <button
                      type="button"
                      aria-label={`Kurangi stok fisik ${itemDisplayName}`}
                      onClick={() =>
                        updateItem(
                          item.id,
                          'physical_stock',
                          Math.max(0, (Number(item.physical_stock) || 0) - 1),
                        )
                      }
                      className="border-brand-200 dark:border-brand-800 text-brand-600 dark:text-brand-400 active:bg-brand-100 dark:active:bg-brand-900/40 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-white shadow-2xs dark:bg-neutral-800"
                    >
                      <IconMinus size={15} />
                    </button>
                  )}
                  <input
                    id={`input-phys-qty-${item.id}`}
                    type="number"
                    min={0}
                    value={item.physical_stock ?? ''}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={(e) => {
                      if (['e', 'E', '+', '-'].includes(e.key)) {
                        e.preventDefault();
                      }
                    }}
                    onChange={(e) => handlePhysQtyChange(e, item.id, updateItem)}
                    onBlur={(e) => handlePhysQtyBlur(e, item, updateItem)}
                    disabled={!isEditable}
                    className="text-brand-700 dark:text-brand-300 border-brand-200 dark:border-brand-800 focus:ring-brand-500 focus:border-brand-500 w-14 rounded-lg border bg-white px-1.5 py-1 text-center font-mono text-base font-bold shadow-inner focus:ring-2 focus:outline-none disabled:opacity-70 dark:bg-neutral-900"
                  />
                  {isEditable && (
                    <button
                      type="button"
                      aria-label={`Tambah stok fisik ${itemDisplayName}`}
                      onClick={() =>
                        updateItem(item.id, 'physical_stock', (Number(item.physical_stock) || 0) + 1)
                      }
                      className="border-brand-200 dark:border-brand-800 text-brand-600 dark:text-brand-400 active:bg-brand-100 dark:active:bg-brand-900/40 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-white shadow-2xs dark:bg-neutral-800"
                    >
                      <IconPlus size={15} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {(item.difference !== 0 || hasReasonOrNote) && (
              <div className="mt-2.5 border-t border-neutral-100 pt-2 dark:border-neutral-800/70">
                {!isNoteExpanded ? (
                  isEditable && (
                    <button
                      type="button"
                      onClick={() => toggleNoteExpanded(item.id)}
                      className="flex w-full items-center justify-between text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                    >
                      <span>+ Alasan / Catatan (opsional)</span>
                      <IconChevronDown size={15} />
                    </button>
                  )
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                        {reasonLabel ? `Alasan: ${reasonLabel}` : 'Alasan & Catatan'}
                      </span>
                      {isEditable && !hasReasonOrNote && (
                        <button
                          type="button"
                          onClick={() => toggleNoteExpanded(item.id)}
                          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
                        >
                          <span>Tutup</span>
                          <IconChevronUp size={14} />
                        </button>
                      )}
                    </div>
                    {item.difference !== 0 && (
                      <div>
                        <label className="mb-1 block text-xs text-neutral-500">Alasan Selisih</label>
                        <SelectInput
                          ariaLabel={`Alasan selisih ${itemDisplayName}`}
                          value={item.reason || ''}
                          onChange={(val) => updateItem(item.id, 'reason', val || null)}
                          options={[{ value: '', label: '-- Pilih Alasan --' }, ...reasonOptions]}
                          placeholder="-- Pilih Alasan --"
                          disabled={!isEditable}
                          searchable={false}
                          inputSize="sm"
                        />
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block text-xs text-neutral-500">Catatan Tambahan</label>
                      <input
                        type="text"
                        value={item.note || ''}
                        onChange={(e) => updateItem(item.id, 'note', e.target.value)}
                        disabled={!isEditable}
                        className="focus:ring-brand-500 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:ring-2 focus:outline-none focus:ring-inset disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800"
                        placeholder="Opsional..."
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface StockOpnameDesktopTableProps {
  filteredItems: UIStockOpnameItem[];
  isEditable: boolean;
  selectAllDesktopRef: React.RefObject<HTMLInputElement | null>;
  allVisibleSelected: boolean;
  toggleSelectAllVisible: () => void;
  selectedIds: Set<string>;
  toggleSelectItem: (id: string) => void;
  selectedRowIndex: number | null;
  setSelectedRowIndex: (idx: number | null) => void;
  reasonOptions: OpnameReasonOption[];
  updateItem: UpdateItemFn;
  onCellKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>,
    index: number,
    col: 'phys' | 'reason' | 'note',
  ) => void;
  onDeleteItem: (item: UIStockOpnameItem) => void;
}

export function StockOpnameDesktopTable({
  filteredItems,
  isEditable,
  selectAllDesktopRef,
  allVisibleSelected,
  toggleSelectAllVisible,
  selectedIds,
  toggleSelectItem,
  selectedRowIndex,
  setSelectedRowIndex,
  reasonOptions,
  updateItem,
  onCellKeyDown,
  onDeleteItem,
}: StockOpnameDesktopTableProps) {
  return (
    <div
      data-opname-table
      className="shadow-elevated animate-fade-in-up hidden overflow-x-auto rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl lg:block dark:border-white/10 dark:bg-neutral-900/60"
      style={{ animationDelay: '100ms' }}
    >
      <table className="w-full min-w-[600px]">
        <thead>
          <tr className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
            {isEditable && (
              <th className="w-10 px-4 py-4 text-left">
                <input
                  ref={selectAllDesktopRef}
                  type="checkbox"
                  aria-label="Pilih semua barang"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
                />
              </th>
            )}
            <th className="px-4 py-4 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Barang
            </th>
            <th className="px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Stok Sistem
            </th>
            <th className="w-32 px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Stok Fisik
            </th>
            <th className="w-24 px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Selisih
            </th>
            <th className="w-48 px-4 py-4 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Alasan
            </th>
            <th className="w-64 px-4 py-4 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Catatan
            </th>
            {isEditable && (
              <th className="w-12 px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400"></th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {filteredItems.map((item, index) => {
            const isSelected = selectedIds.has(item.id);
            const isRowActive = isEditable && selectedRowIndex === index;
            const itemDisplayName = item.inventory?.nama_barang || item.inventory_id;
            return (
              <tr
                key={item.id}
                data-opname-row-index={index}
                className={`${
                  index >= 15
                    ? '[content-visibility:auto] [contain-intrinsic-block-size:auto_3.75rem] '
                    : ''
                }${
                  isSelected
                    ? 'bg-brand-50/40 dark:bg-brand-950/20'
                    : isRowActive
                      ? 'bg-brand-50/30 ring-brand-200/80 dark:bg-brand-900/20 dark:ring-brand-800/50 ring-1 ring-inset'
                      : ''
                } transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/30`}
              >
                {isEditable && (
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label={`Pilih ${itemDisplayName}`}
                      checked={isSelected}
                      onChange={() => toggleSelectItem(item.id)}
                      className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
                    />
                  </td>
                )}
                <td className="px-4 py-3 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {itemDisplayName}
                </td>
                <td className="px-4 py-3 text-right font-mono text-sm text-neutral-600 dark:text-neutral-300">
                  {item.system_stock}
                </td>
                <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                  <input
                    id={`input-phys-qty-desk-${item.id}`}
                    aria-label={`Stok fisik ${itemDisplayName}`}
                    type="number"
                    min={0}
                    value={item.physical_stock ?? ''}
                    onFocus={(e) => {
                      setSelectedRowIndex(index);
                      e.target.select();
                    }}
                    onKeyDown={(e) => {
                      if (['e', 'E', '+', '-'].includes(e.key)) {
                        e.preventDefault();
                        return;
                      }
                      onCellKeyDown(e, index, 'phys');
                    }}
                    onChange={(e) => handlePhysQtyChange(e, item.id, updateItem)}
                    onBlur={(e) => handlePhysQtyBlur(e, item, updateItem)}
                    disabled={!isEditable}
                    className="focus:ring-brand-500 focus:border-brand-500 w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-right font-mono font-medium shadow-sm focus:ring-2 focus:outline-none focus:ring-inset disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800"
                  />
                </td>
                <td className="px-4 py-3 text-right">
                  <span
                    className={`inline-flex rounded px-2 py-0.5 font-mono text-xs font-medium ${item.difference > 0 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : item.difference < 0 ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400' : 'text-neutral-500'}`}
                  >
                    {item.difference > 0 ? '+' : ''}
                    {item.difference}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                  <SelectInput
                    triggerId={`select-reason-desk-${item.id}`}
                    ariaLabel={`Alasan selisih ${itemDisplayName}`}
                    value={item.reason || ''}
                    onChange={(val) => updateItem(item.id, 'reason', val || null)}
                    options={[{ value: '', label: 'Pilih Alasan' }, ...reasonOptions]}
                    placeholder="Pilih Alasan"
                    disabled={!isEditable || item.difference === 0}
                    searchable={false}
                    inputSize="sm"
                    usePortal
                    onFocus={() => setSelectedRowIndex(index)}
                    onTriggerKeyDown={(e, dropdownOpen) => {
                      if (dropdownOpen) return;
                      onCellKeyDown(e, index, 'reason');
                    }}
                  />
                </td>
                <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                  <input
                    id={`input-note-desk-${item.id}`}
                    data-opname-col="note"
                    aria-label={`Catatan ${itemDisplayName}`}
                    type="text"
                    value={item.note || ''}
                    onFocus={(e) => {
                      setSelectedRowIndex(index);
                      e.currentTarget.select();
                    }}
                    onKeyDown={(e) => onCellKeyDown(e, index, 'note')}
                    onChange={(e) => updateItem(item.id, 'note', e.target.value)}
                    disabled={!isEditable}
                    className="focus:ring-brand-500 w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm shadow-sm focus:ring-2 focus:outline-none focus:ring-inset disabled:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800"
                    placeholder="Catatan"
                  />
                </td>
                {isEditable && (
                  <td className="px-4 py-3 text-right text-sm">
                    <button
                      type="button"
                      aria-label={`Hapus ${itemDisplayName}`}
                      onClick={() => onDeleteItem(item)}
                      className="rounded-md p-1.5 text-rose-500 transition-colors hover:bg-rose-100 dark:text-rose-400 dark:hover:bg-rose-900/30"
                    >
                      <IconTrash size={16} />
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {isEditable && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200/60 bg-neutral-50/70 px-4 py-2.5 text-xs text-neutral-500 dark:border-neutral-800/60 dark:bg-neutral-900/50 dark:text-neutral-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-neutral-600 dark:text-neutral-300">Shortcut:</span>
            <span>
              <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                /
              </kbd>{' '}
              Cari Barang
            </span>
            <span>
              <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                F2
              </kbd>{' '}
              Stok Fisik
            </span>
            <span>
              <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                F3
              </kbd>{' '}
              Alasan
            </span>
            <span>
              <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                F4
              </kbd>{' '}
              Catatan
            </span>
            <span>
              <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                ↑↓
              </kbd>{' '}
              /{' '}
              <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                Tab
              </kbd>{' '}
              Pindah Sel
            </span>
            <span>
              <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                Enter
              </kbd>{' '}
              Scan / Buka Alasan
            </span>
            <span>
              <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                Del
              </kbd>{' '}
              Hapus Baris
            </span>
            <span>
              <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                Esc
              </kbd>{' '}
              Keluar
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

interface StockOpnameMobileSheetProps {
  isOpen: boolean;
  onClose: () => void;
  isDraft: boolean;
  isPending: boolean;
  itemsCount: number;
  coverageSummary: UncountedOpnameSummary | null;
  positiveDiffTotal: number;
  negativeDiffTotal: number;
  hasChanges: boolean;
  saving: boolean;
  processing: boolean;
  submittingAction: 'save' | 'submit' | null;
  saveProgress: { current: number; total: number };
  onOpenUncounted: () => void;
  onRequestDiscard: () => void;
  onSaveChanges: () => void;
  onSubmit: () => void;
  onRequestReject: () => void;
  onApprove: () => void;
}

export function StockOpnameMobileSheet({
  isOpen,
  onClose,
  isDraft,
  isPending,
  itemsCount,
  coverageSummary,
  positiveDiffTotal,
  negativeDiffTotal,
  hasChanges,
  saving,
  processing,
  submittingAction,
  saveProgress,
  onOpenUncounted,
  onRequestDiscard,
  onSaveChanges,
  onSubmit,
  onRequestReject,
  onApprove,
}: StockOpnameMobileSheetProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isBottomSheetOnMobile
      title={
        isDraft
          ? 'Selesaikan Stock Opname'
          : isPending
            ? 'Tinjau Stock Opname'
            : 'Ringkasan Stock Opname'
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-neutral-200/70 bg-neutral-50/80 p-3 dark:border-neutral-800 dark:bg-neutral-800/50">
            <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Total Item
            </div>
            <div className="mt-0.5 text-lg font-bold text-neutral-900 tabular-nums dark:text-white">
              {itemsCount}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenUncounted}
            className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 text-left transition-colors hover:bg-amber-100/70 dark:border-amber-900/50 dark:bg-amber-950/30"
          >
            <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
              Belum Diopname
            </div>
            <div className="mt-0.5 text-lg font-bold text-amber-700 tabular-nums dark:text-amber-400">
              {coverageSummary ? coverageSummary.uncounted_count : '-'}
            </div>
            {coverageSummary && (
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {coverageSummary.counted_count}/{coverageSummary.total_eligible} terhitung
              </div>
            )}
          </button>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Selisih Positif
            </div>
            <div className="mt-0.5 text-lg font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              +{positiveDiffTotal}
            </div>
          </div>
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/70 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
            <div className="text-xs font-medium text-rose-700 dark:text-rose-400">
              Selisih Negatif
            </div>
            <div className="mt-0.5 text-lg font-bold text-rose-700 tabular-nums dark:text-rose-400">
              {negativeDiffTotal}
            </div>
          </div>
        </div>

        {isDraft && (
          <div className="flex flex-col gap-2 pt-1">
            {hasChanges && (
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={onRequestDiscard}
                  disabled={saving}
                  className="flex-1 whitespace-nowrap"
                >
                  <IconX size={16} />
                  <span>Batalkan Perubahan</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={onSaveChanges}
                  disabled={saving}
                  className="flex-1 whitespace-nowrap"
                >
                  {submittingAction === 'save' ? (
                    <IconLoader2 size={16} className="animate-spin" />
                  ) : (
                    <IconDeviceFloppy size={16} />
                  )}
                  <span>
                    {submittingAction === 'save' && saveProgress.total > 0
                      ? `Simpan (${saveProgress.current}/${saveProgress.total})`
                      : 'Simpan Draft'}
                  </span>
                </Button>
              </div>
            )}
            <Button
              type="button"
              variant="primary"
              onClick={onSubmit}
              disabled={saving}
              className="shadow-brand w-full whitespace-nowrap"
            >
              {submittingAction === 'submit' ? (
                <IconLoader2 size={18} className="animate-spin" />
              ) : (
                <IconSend size={18} />
              )}
              <span>{submittingAction === 'submit' ? 'Mengirim...' : 'Submit untuk Approval'}</span>
            </Button>
          </div>
        )}

        {isPending && (
          <RoleGuard roles={['admin', 'kepala_cabang']}>
            <div className="flex gap-2.5 pt-1">
              <Button
                type="button"
                variant="danger"
                onClick={onRequestReject}
                disabled={saving || processing}
                className="flex-1 whitespace-nowrap"
              >
                <IconX size={18} />
                <span>Tolak</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={onApprove}
                disabled={saving || processing}
                className="shadow-brand flex-1 whitespace-nowrap"
              >
                {processing ? (
                  <IconLoader2 size={18} className="animate-spin" />
                ) : (
                  <IconCheck size={18} />
                )}
                <span>{processing ? 'Memproses...' : 'Setujui'}</span>
              </Button>
            </div>
          </RoleGuard>
        )}
      </div>
    </Modal>
  );
}
