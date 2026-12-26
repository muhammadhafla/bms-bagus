'use client';

import React from 'react';
import {
  IconArrowLeft,
  IconArrowRight,
  IconBarcode,
  IconBox,
  IconBuildingWarehouse,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconClipboardCheck,
  IconDeviceFloppy,
  IconLoader2,
  IconMinus,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSend,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import type { StockOpname, StockOpnameItem, UncountedOpnameSummary } from '@/lib/api/stockOpname';
import SelectInput from '@/components/ui/SelectInput';
import { Badge, Button, ConfirmDialog, Modal } from '@/components/ui';
import { Portal } from '@/components/ui/Portal';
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

interface StockOpnameHeaderSectionProps {
  opname: StockOpname | null;
  statusBadgeVariant: Record<string, 'warning' | 'info' | 'success' | 'danger' | 'default'>;
  statusLabels: Record<string, string>;
  isDraft: boolean;
  isPending: boolean;
  autoSaveStatus: 'idle' | 'saving' | 'saved' | 'error';
  hasChanges: boolean;
  refreshing: boolean;
  saving: boolean;
  processing: boolean;
  submittingAction: 'save' | 'submit' | null;
  saveProgress: { current: number; total: number };
  onBack: () => void;
  onRefresh: () => void;
  onRequestDiscard: () => void;
  onSaveChanges: () => void;
  onSubmit: () => void;
  onRequestReject: () => void;
  onApprove: () => void;
}

export function StockOpnameHeaderSection({
  opname,
  statusBadgeVariant,
  statusLabels,
  isDraft,
  isPending,
  autoSaveStatus,
  hasChanges,
  refreshing,
  saving,
  processing,
  submittingAction,
  saveProgress,
  onBack,
  onRefresh,
  onRequestDiscard,
  onSaveChanges,
  onSubmit,
  onRequestReject,
  onApprove,
}: StockOpnameHeaderSectionProps) {
  return (
    <div className="animate-fade-in-up mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center justify-between gap-2 lg:justify-start lg:gap-4">
        <div className="flex min-w-0 items-center gap-2.5 lg:gap-4">
          <button
            type="button"
            aria-label="Kembali ke Daftar Stock Opname"
            onClick={onBack}
            className="-ml-1.5 rounded-xl p-2 text-neutral-600 transition-all hover:bg-neutral-100 active:scale-95 lg:hidden dark:text-neutral-400 dark:hover:bg-neutral-800"
          >
            <IconArrowLeft className="h-5 w-5" />
          </button>
          <div className="from-brand-600 to-brand-700 shadow-brand hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br lg:flex lg:h-12 lg:w-12">
            <IconSearch className="h-5 w-5 text-white lg:h-6 lg:w-6" stroke={1.5} />
          </div>
          <div className="min-w-0">
            <h1 className="line-clamp-1 text-lg font-extrabold tracking-tight text-neutral-900 sm:text-2xl lg:text-4xl dark:text-white">
              Detail Stock Opname
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs lg:gap-2 lg:text-sm">
              <span className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-2 py-0.5 font-semibold text-brand-700 lg:gap-1.5 lg:px-2.5 lg:py-1 dark:bg-brand-900/30 dark:text-brand-300">
                <IconBuildingWarehouse className="h-3.5 w-3.5 lg:h-4 lg:w-4" />
                {opname?.gudang?.nama || 'Gudang Pusat'} ({opname?.gudang?.kode_gudang || 'GD-PST'})
              </span>
              {opname?.note && (
                <span className="rounded-lg bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600 lg:px-2.5 lg:py-1 dark:bg-neutral-800 dark:text-neutral-400">
                  {opname.note}
                </span>
              )}
              <Badge variant={statusBadgeVariant[opname?.status || 'draft']} size="sm">
                {statusLabels[opname?.status || 'draft']}
              </Badge>
              {isDraft && autoSaveStatus === 'saving' && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                  <IconLoader2 size={12} className="animate-spin" />
                  Menyimpan otomatis...
                </span>
              )}
              {isDraft && autoSaveStatus === 'saved' && !hasChanges && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <IconCheck size={12} />
                  Tersimpan
                </span>
              )}
              {isDraft && autoSaveStatus === 'error' && hasChanges && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                  Tersimpan lokal
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing || saving || processing}
          aria-label="Muat Ulang"
          className="shrink-0 rounded-xl border border-neutral-200/80 bg-white/80 p-2 text-neutral-600 shadow-xs transition-all hover:bg-neutral-100 active:scale-95 disabled:opacity-50 lg:hidden dark:border-neutral-700/80 dark:bg-neutral-900/80 dark:text-neutral-300 dark:hover:bg-neutral-800"
        >
          <IconRefresh size={18} className={refreshing ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="hidden items-center gap-2 lg:flex">
        <Button variant="secondary" onClick={onBack}>
          <IconArrowLeft size={20} />
          <span>Kembali</span>
        </Button>
        <Button
          variant="secondary"
          onClick={onRefresh}
          disabled={refreshing || saving || processing}
        >
          <IconRefresh size={20} className={refreshing ? 'animate-spin' : ''} />
          <span>{refreshing ? 'Memuat...' : 'Muat Ulang'}</span>
        </Button>

        {isDraft && (
          <>
            {hasChanges && (
              <div className="group relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2 -right-1 z-10 hidden -translate-y-1/2 transform rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-bold text-neutral-600 group-hover:block sm:block dark:bg-neutral-700 dark:text-neutral-300"
                >
                  F6
                </span>
                <Button
                  variant="secondary"
                  onClick={onRequestDiscard}
                  disabled={saving}
                  aria-keyshortcuts="F6"
                >
                  <IconRefresh size={20} />
                  <span>Batal</span>
                </Button>
              </div>
            )}
            {hasChanges && (
              <div className="group relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2 -right-1 z-10 hidden -translate-y-1/2 transform rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-bold text-neutral-600 group-hover:block sm:block dark:bg-neutral-700 dark:text-neutral-300"
                >
                  F8
                </span>
                <Button onClick={onSaveChanges} disabled={saving} aria-keyshortcuts="F8">
                  {submittingAction === 'save' ? (
                    <IconLoader2 size={20} className="animate-spin" />
                  ) : (
                    <IconDeviceFloppy size={20} />
                  )}
                  <span>
                    {submittingAction === 'save' && saveProgress.total > 0
                      ? `Menyimpan (${saveProgress.current}/${saveProgress.total})...`
                      : submittingAction === 'save'
                        ? 'Menyimpan...'
                        : 'Simpan'}
                  </span>
                </Button>
              </div>
            )}
            <div className="group relative">
              <span
                aria-hidden="true"
                className="bg-brand-200 dark:bg-brand-900 text-brand-700 dark:text-brand-300 pointer-events-none absolute -top-2 -right-1 z-10 hidden -translate-y-1/2 transform rounded px-1.5 py-0.5 text-[10px] font-bold group-hover:block sm:block"
              >
                F9
              </span>
              <Button
                onClick={onSubmit}
                disabled={saving}
                className="shadow-brand"
                aria-keyshortcuts="F9"
              >
                <IconSend size={20} />
                <span>{submittingAction === 'submit' ? 'Mengirim...' : 'Submit'}</span>
              </Button>
            </div>
          </>
        )}
        {isPending && (
          <RoleGuard roles={['admin', 'kepala_cabang']}>
            <Button variant="danger" onClick={onRequestReject} disabled={saving}>
              <IconX size={20} />
              <span>Tolak</span>
            </Button>
            <Button
              variant="primary"
              className="shadow-brand"
              onClick={onApprove}
              disabled={saving || processing}
            >
              {processing ? (
                <IconLoader2 size={20} className="animate-spin" />
              ) : (
                <IconCheck size={20} />
              )}
              <span>{processing ? 'Memproses...' : 'Setujui'}</span>
            </Button>
          </RoleGuard>
        )}
      </div>
    </div>
  );
}

interface StockOpnameSummarySectionProps {
  itemsCount: number;
  positiveDiffTotal: number;
  negativeDiffTotal: number;
  coverageSummary: UncountedOpnameSummary | null;
  isDraft: boolean;
  isPending: boolean;
  hasChanges: boolean;
  autoSaveStatus: 'idle' | 'saving' | 'saved' | 'error';
  statusLabel: string;
  onOpenUncounted: () => void;
  onOpenMobileSheet: () => void;
}

export function StockOpnameSummarySection({
  itemsCount,
  positiveDiffTotal,
  negativeDiffTotal,
  coverageSummary,
  isDraft,
  isPending,
  hasChanges,
  autoSaveStatus,
  statusLabel,
  onOpenUncounted,
  onOpenMobileSheet,
}: StockOpnameSummarySectionProps) {
  const mobileSubtitle =
    isDraft && autoSaveStatus === 'saving'
      ? 'Menyimpan otomatis...'
      : isDraft && autoSaveStatus === 'error' && hasChanges
        ? 'Tersimpan lokal (belum tersinkron)'
        : isDraft && hasChanges
          ? 'Perubahan belum disimpan'
          : isDraft && autoSaveStatus === 'saved'
            ? coverageSummary
              ? `Tersimpan • ${coverageSummary.counted_count}/${coverageSummary.total_eligible} terhitung`
              : 'Semua perubahan tersimpan'
            : coverageSummary
              ? `${coverageSummary.counted_count}/${coverageSummary.total_eligible} terhitung`
              : statusLabel;

  return (
    <>
      <div className="mb-6 hidden w-full gap-4 lg:grid lg:grid-cols-4">
        <div className="lg:shadow-elevated flex flex-col justify-center rounded-2xl border border-white/40 bg-white/70 p-4 text-left backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60">
          <div className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
            Total Item
          </div>
          <div className="mt-1 text-2xl font-bold text-neutral-900 dark:text-white">
            {itemsCount}
          </div>
        </div>
        <div className="lg:shadow-elevated flex flex-col justify-center rounded-2xl border border-white/40 bg-white/70 p-4 text-left backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60">
          <div className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
            Selisih Positif
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            +{positiveDiffTotal}
          </div>
        </div>
        <div className="lg:shadow-elevated flex flex-col justify-center rounded-2xl border border-white/40 bg-white/70 p-4 text-left backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60">
          <div className="text-sm font-medium text-rose-600 dark:text-rose-400">
            Selisih Negatif
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {negativeDiffTotal}
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenUncounted}
          className="lg:shadow-elevated flex flex-col justify-center rounded-2xl border border-white/40 bg-white/70 p-4 text-left backdrop-blur-xl transition-colors hover:bg-white/90 dark:border-white/10 dark:bg-neutral-900/60"
        >
          <div className="text-sm font-medium text-amber-700 dark:text-amber-400">
            Belum Diopname
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-400">
            {coverageSummary ? coverageSummary.uncounted_count : '-'}
          </div>
          {coverageSummary && (
            <div className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              {coverageSummary.counted_count}/{coverageSummary.total_eligible} terhitung
            </div>
          )}
        </button>
      </div>

      <div className="fixed right-0 bottom-0 left-0 z-40 rounded-t-3xl border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_40px_rgba(0,0,0,0.1)] lg:hidden dark:border-neutral-800 dark:bg-neutral-900 dark:shadow-[0_-10px_40px_rgba(0,0,0,0.3)]">
        <button
          type="button"
          onClick={onOpenMobileSheet}
          aria-label="Buka ringkasan dan aksi stock opname"
          className="flex h-[4.5rem] w-full items-center justify-between rounded-t-3xl px-4 text-left transition-colors hover:bg-neutral-50 active:bg-neutral-100 dark:hover:bg-neutral-800/50 dark:active:bg-neutral-800"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="bg-brand-50 dark:bg-brand-900/30 relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
              <IconClipboardCheck className="text-brand-600 dark:text-brand-400" size={20} />
              {isDraft && hasChanges && (
                <span
                  aria-label="Ada perubahan belum disimpan"
                  className="bg-brand-500 absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-neutral-900"
                />
              )}
            </div>
            <div className="min-w-0">
              <p className="mb-0.5 truncate text-[11px] leading-tight font-medium text-neutral-500 dark:text-neutral-400">
                {mobileSubtitle}
              </p>
              <div className="flex items-center gap-2">
                <span className="text-base leading-tight font-black text-neutral-900 tabular-nums dark:text-white">
                  {itemsCount} Barang
                </span>
                {(positiveDiffTotal > 0 || negativeDiffTotal < 0) && (
                  <span className="flex items-center gap-1 text-xs font-bold tabular-nums">
                    {positiveDiffTotal > 0 && (
                      <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                        +{positiveDiffTotal}
                      </span>
                    )}
                    {negativeDiffTotal < 0 && (
                      <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400">
                        {negativeDiffTotal}
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="text-brand-600 dark:text-brand-400 flex shrink-0 items-center gap-1 pl-2 text-sm font-bold">
            <span>{isDraft ? 'Proses' : isPending ? 'Tinjau' : 'Ringkasan'}</span>
            <IconArrowRight size={18} />
          </div>
        </button>
      </div>
    </>
  );
}

interface StockOpnameEmptyStateProps {
  isDraft: boolean;
  onStartScan: () => void;
}

export function StockOpnameEmptyState({ isDraft, onStartScan }: StockOpnameEmptyStateProps) {
  return (
    <div
      className="shadow-elevated animate-fade-in-up flex flex-col items-center justify-center rounded-3xl border border-white/40 bg-white/70 px-4 py-20 text-center backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60"
      style={{ animationDelay: '100ms' }}
    >
      <div className="bg-brand-50 dark:bg-brand-900/20 text-brand-500 dark:text-brand-400 mb-6 flex h-20 w-20 items-center justify-center rounded-full">
        <IconBox size={40} stroke={1.5} />
      </div>
      <h3 className="mb-2 text-lg font-bold text-neutral-900 dark:text-white">
        Belum ada barang
      </h3>
      <p className="mb-8 max-w-sm text-sm text-neutral-500 dark:text-neutral-400">
        Scan barcode atau cari nama barang untuk mulai melakukan perhitungan stok fisik.
      </p>
      {isDraft && (
        <>
          <Button onClick={onStartScan} className="shadow-brand h-12 rounded-xl px-6">
            <IconBarcode size={20} className="mr-2" />
            Mulai Scan Barang
          </Button>
          <p className="mt-6 hidden rounded-xl border border-neutral-200/50 bg-neutral-100/80 px-4 py-2.5 text-xs text-neutral-400 sm:text-sm lg:block dark:border-neutral-800/50 dark:bg-neutral-900/80">
            <span className="font-semibold text-neutral-500 dark:text-neutral-300">
              Shortcut:
            </span>{' '}
            Tekan <kbd className="font-mono font-semibold">/</kbd> (Scan/Cari),{' '}
            <kbd className="font-mono font-semibold">F2</kbd> (Stok Fisik),{' '}
            <kbd className="font-mono font-semibold">F3</kbd> (Alasan),{' '}
            <kbd className="font-mono font-semibold">F4</kbd> (Catatan),{' '}
            <kbd className="font-mono font-semibold">F8</kbd> (Simpan),{' '}
            <kbd className="font-mono font-semibold">F9</kbd> (Submit).
          </p>
        </>
      )}
    </div>
  );
}

interface StockOpnameConfirmDialogsProps {
  showConfirmDiscard: boolean;
  onConfirmDiscard: () => void;
  onCancelDiscard: () => void;
  showConfirmRefresh: boolean;
  onConfirmRefresh: () => void;
  onCancelRefresh: () => void;
  showConfirmBulkDelete: boolean;
  selectedCount: number;
  bulkDeleting: boolean;
  onConfirmBulkDelete: () => void;
  onCancelBulkDelete: () => void;
  itemToDeleteName: string | null;
  deletingItem: boolean;
  onConfirmRemoveItem: () => void;
  onCancelRemoveItem: () => void;
}

export function StockOpnameConfirmDialogs({
  showConfirmDiscard,
  onConfirmDiscard,
  onCancelDiscard,
  showConfirmRefresh,
  onConfirmRefresh,
  onCancelRefresh,
  showConfirmBulkDelete,
  selectedCount,
  bulkDeleting,
  onConfirmBulkDelete,
  onCancelBulkDelete,
  itemToDeleteName,
  deletingItem,
  onConfirmRemoveItem,
  onCancelRemoveItem,
}: StockOpnameConfirmDialogsProps) {
  return (
    <>
      <ConfirmDialog
        isOpen={showConfirmDiscard}
        title="Batalkan Perubahan"
        message="Semua perubahan yang belum disimpan akan hilang. Yakin ingin melanjutkan?"
        confirmLabel="Ya, Batalkan"
        cancelLabel="Tidak, Tetap"
        onConfirm={onConfirmDiscard}
        onCancel={onCancelDiscard}
      />

      <ConfirmDialog
        isOpen={showConfirmRefresh}
        title="Muat Ulang Data"
        message="Ada perubahan yang belum disimpan. Muat ulang akan membatalkan perubahan lokal Anda. Lanjutkan?"
        confirmLabel="Ya, Muat Ulang"
        cancelLabel="Batal"
        onConfirm={onConfirmRefresh}
        onCancel={onCancelRefresh}
      />

      <ConfirmDialog
        isOpen={showConfirmBulkDelete}
        title="Hapus Barang Terpilih"
        message={`Yakin ingin menghapus ${selectedCount} barang terpilih dari daftar opname? Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel={bulkDeleting ? 'Menghapus...' : 'Ya, Hapus'}
        cancelLabel="Batal"
        danger
        isLoading={bulkDeleting}
        onConfirm={onConfirmBulkDelete}
        onCancel={() => !bulkDeleting && onCancelBulkDelete()}
      />

      <ConfirmDialog
        isOpen={itemToDeleteName !== null}
        title="Hapus Barang"
        message={`Yakin ingin menghapus "${itemToDeleteName}" dari daftar opname?`}
        confirmLabel={deletingItem ? 'Menghapus...' : 'Ya, Hapus'}
        cancelLabel="Batal"
        danger
        isLoading={deletingItem}
        onConfirm={onConfirmRemoveItem}
        onCancel={() => !deletingItem && onCancelRemoveItem()}
      />
    </>
  );
}

interface StockOpnameRejectModalProps {
  open: boolean;
  rejectNote: string;
  saving: boolean;
  onChangeNote: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function StockOpnameRejectModal({
  open,
  rejectNote,
  saving,
  onChangeNote,
  onClose,
  onConfirm,
}: StockOpnameRejectModalProps) {
  if (!open) return null;

  return (
    <Portal>
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50">
        <div className="w-full max-w-md rounded-lg bg-white p-6 dark:bg-neutral-900">
          <h3 className="mb-4 text-lg font-bold">Tolak Stock Opname</h3>
          <textarea
            value={rejectNote}
            onChange={(e) => onChangeNote(e.target.value)}
            className="mb-4 h-24 w-full resize-none rounded-lg border border-neutral-200 p-3 dark:border-neutral-700"
            placeholder="Masukkan alasan penolakan..."
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={onClose}
              disabled={saving}
              className="whitespace-nowrap"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={onConfirm}
              loading={saving}
              disabled={!rejectNote.trim() || saving}
              className="whitespace-nowrap"
            >
              Tolak
            </Button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
