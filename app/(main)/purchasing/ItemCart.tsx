import React, { useState, useRef, useEffect } from 'react';
import {
  IconTrash,
  IconPackageImport,
  IconFileImport,
  IconCamera,
  IconTrendingUp,
  IconTrendingDown,
  IconAlertTriangle,
} from '@tabler/icons-react';
import { formatCurrency } from '@/lib/utils';
import { PriceInput } from '@/components/ui/PriceInput';
import { PurchaseHistoryModal } from '@/components/inventory/PurchaseHistoryModal';
import { PercentInput } from '@/components/purchasing/PercentInput';
import type { TableEditMode } from '@/components/inventory/useTableNavigation';
import type { DiscountMode } from '@/lib/utils/pembelian-discount';

interface ItemCartProps {
  items: import('@/lib/store').CartItem[];
  selectedIndex: number | null;
  editMode: TableEditMode;
  editValue: number;
  setSelectedIndex: (index: number | null) => void;
  setEditMode: (mode: TableEditMode) => void;
  setEditValue: (val: number) => void;
  handleEditSubmit: () => void;
  handleEditKeyDown: (e: React.KeyboardEvent<HTMLDivElement>, index: number) => void;
  onUpdateDiskon: (id: string, value: number, mode?: DiscountMode) => void;
  selectedLineIds: Set<string>;
  onToggleSelectRow: (lineId: string, index: number, shiftKey: boolean) => void;
  onToggleSelectAll: () => void;
  removeItem: (id: string) => void;
  canViewHpp?: boolean;
  onCsvFileSelected?: (file: File) => void;
  onOcrClick?: () => void;
}

export const ItemCart = React.memo(function ItemCart({
  items,
  selectedIndex,
  editMode,
  editValue,
  setSelectedIndex,
  setEditMode,
  setEditValue,
  handleEditSubmit,
  handleEditKeyDown,
  onUpdateDiskon,
  selectedLineIds,
  onToggleSelectRow,
  onToggleSelectAll,
  removeItem,
  canViewHpp = true,
  onCsvFileSelected,
  onOcrClick,
}: ItemCartProps) {
  const [historyItem, setHistoryItem] = useState<{ id: string; name: string } | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const suppressBlurRef = useRef(false);

  const safeItems = Array.isArray(items) ? items : [];
  const allSelected =
    safeItems.length > 0 &&
    safeItems.every((item) => selectedLineIds.has(item.lineId ?? item.id));
  const isIndeterminate =
    safeItems.length > 0 &&
    !allSelected &&
    safeItems.some((item) => selectedLineIds.has(item.lineId ?? item.id));

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = isIndeterminate;
    }
  }, [isIndeterminate]);

  if (safeItems.length === 0) {
    const canImportCsv = Boolean(canViewHpp && onCsvFileSelected);
    const canScanOcr = Boolean(canViewHpp && onOcrClick);

    return (
      <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-neutral-400">
        <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-[2rem] border-2 border-dashed border-neutral-200 bg-neutral-50/50 shadow-sm backdrop-blur-md sm:mb-6 sm:h-28 sm:w-28 dark:border-neutral-800 dark:bg-neutral-900/50">
          <IconPackageImport className="h-10 w-10 text-neutral-400 sm:h-12 sm:w-12" stroke={1.5} />
        </div>
        <h3 className="mb-2 text-center text-lg font-bold text-neutral-700 sm:text-xl dark:text-neutral-200">
          Belum ada barang
        </h3>
        <p className="max-w-xs text-center text-sm leading-relaxed text-neutral-500 sm:max-w-sm sm:text-base dark:text-neutral-400">
          Gunakan fitur pencarian atau scan barcode untuk mulai menambahkan barang masuk.
        </p>

        {(canImportCsv || canScanOcr) && (
          <div className="mt-5 flex flex-col items-center gap-2">
            {canImportCsv && (
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                aria-label="Pilih file CSV untuk diimpor"
                onChange={(e) => {
                  const selectedFile = e.target.files?.[0];
                  e.target.value = '';
                  if (selectedFile) {
                    onCsvFileSelected?.(selectedFile);
                  }
                }}
              />
            )}
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {canScanOcr && (
                <button
                  type="button"
                  onClick={onOcrClick}
                  className="btn-press inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
                >
                  <IconCamera size={18} stroke={1.75} />
                  <span>Scan Nota (OCR)</span>
                </button>
              )}
              {canImportCsv && (
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="btn-press inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white/90 px-4 py-2 text-sm font-semibold text-neutral-700 shadow-sm transition-colors hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-700 dark:border-neutral-700 dark:bg-neutral-900/90 dark:text-neutral-200 dark:hover:border-brand-700 dark:hover:bg-brand-950/40 dark:hover:text-brand-300"
                >
                  <IconFileImport size={18} stroke={1.75} />
                  <span>Pilih File CSV</span>
                </button>
              )}
            </div>
            <p className="hidden text-xs text-neutral-400 lg:block dark:text-neutral-500">
              atau tarik &amp; lepas file CSV atau 1–4 foto nota ke area ini
            </p>
          </div>
        )}

        <p className="mt-6 hidden rounded-xl border border-neutral-200/50 bg-neutral-100/80 px-4 py-2.5 text-xs text-neutral-400 sm:text-sm lg:block dark:border-neutral-800/50 dark:bg-neutral-900/80">
          <span className="font-semibold text-neutral-500 dark:text-neutral-300">Shortcut:</span>{' '}
          Tekan F2 (Qty), F3 (Harga Beli), F7 (Diskon), F4 (Harga Jual). Gunakan Enter, Tab, atau
          Panah Atas/Bawah untuk berpindah sel.
        </p>
      </div>
    );
  }

  return (
    <div className="custom-scrollbar h-full overflow-x-auto overflow-y-auto">
      <table className="hidden w-full min-w-[980px] lg:table">
        <thead className="sticky top-0 z-10 border-b border-neutral-200/50 bg-white/90 backdrop-blur-xl dark:border-neutral-800/50 dark:bg-neutral-950/90">
          <tr>
            <th className="w-10 px-3 py-3.5 text-center">
              <input
                ref={selectAllRef}
                type="checkbox"
                checked={allSelected}
                onChange={onToggleSelectAll}
                aria-label="Pilih semua barang di keranjang"
                className="h-4 w-4 cursor-pointer rounded border-neutral-300 accent-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-neutral-600"
              />
            </th>
            <th className="w-10 px-2 py-3.5 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
              #
            </th>
            <th className="px-3 py-3.5 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
              Barcode
            </th>
            <th className="px-3 py-3.5 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
              Nama Barang
            </th>
            <th className="px-3 py-3.5 text-right text-sm font-semibold text-neutral-600 dark:text-neutral-400">
              Qty
            </th>
            {canViewHpp && (
              <th className="px-3 py-3.5 text-right text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                Harga Beli
              </th>
            )}
            {canViewHpp && (
              <th className="px-3 py-3.5 text-right text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                Diskon
              </th>
            )}
            <th className="px-3 py-3.5 text-right text-sm font-semibold text-neutral-600 dark:text-neutral-400">
              Harga Jual
            </th>
            {canViewHpp && (
              <th className="px-3 py-3.5 text-right text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                Subtotal
              </th>
            )}
            <th className="w-14 px-3 py-3.5 text-center text-sm font-semibold text-neutral-600 dark:text-neutral-400">
              Aksi
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
          {safeItems.map((item, index) => {
            const rowKey = item.lineId ?? item.id;
            const isChecked = selectedLineIds.has(rowKey);

            const prevBeli = canViewHpp ? (item.harga_beli_terakhir ?? 0) : 0;
            const currBeliGross = canViewHpp ? (item.harga_beli ?? 0) : 0;
            const currBeliReal = canViewHpp ? (item.harga_final ?? currBeliGross) : 0;
            const diffBeli = currBeliReal - prevBeli;
            const isNaik = canViewHpp && prevBeli > 0 && currBeliReal > prevBeli;
            const isTurun = canViewHpp && prevBeli > 0 && currBeliReal < prevBeli;
            const percentBeli = prevBeli > 0 ? (Math.abs(diffBeli) / prevBeli) * 100 : 0;

            const currJual = item.harga_jual ?? 0;
            const isRugi = canViewHpp && currBeliReal > 0 && currJual > 0 && currJual <= currBeliReal;

            const itemDiscountMode: DiscountMode =
              item.diskon_mode ?? ((item.diskon_persen || 0) > 0 ? 'persen' : 'rp');
            const itemDiskonNominal = item.diskon || 0;
            const itemDiskonPersen = item.diskon_persen || 0;

            return (
              <tr
                key={item.lineId ?? `${item.id}-${index}`}
                className={`transition-colors ${
                  isChecked
                    ? 'bg-brand-50/70 dark:bg-brand-950/30'
                    : selectedIndex === index
                      ? 'bg-brand-50/40 dark:bg-brand-900/20'
                      : 'hover:bg-neutral-100/75 dark:hover:bg-neutral-800/40'
                }`}
              >
                <td className="px-3 py-2.5 text-center">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => {}}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelectRow(rowKey, index, e.shiftKey);
                    }}
                    aria-label={`Pilih ${item.nama_barang}`}
                    className="h-4 w-4 cursor-pointer rounded border-neutral-300 accent-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-neutral-600"
                  />
                </td>
                <td className="px-2 py-2.5 text-sm text-neutral-600 dark:text-neutral-400">
                  {index + 1}
                </td>
                <td className="px-3 py-2.5 font-mono text-xs text-neutral-700 dark:text-neutral-300">
                  {item.barcode || item.kode_barcode || '-'}
                </td>
                <td className="px-3 py-2.5 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {item.nama_barang}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {selectedIndex === index && editMode === 'qty' ? (
                    <div
                      className="ml-auto w-20"
                      onKeyDownCapture={(e) => {
                        if (['Enter', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
                          handleEditKeyDown(e, index);
                        }
                      }}
                    >
                      <PriceInput
                        value={editValue}
                        onChange={setEditValue}
                        onBlur={handleEditSubmit}
                        className="!rounded-lg border border-neutral-300 bg-white !px-2.5 !py-1.5 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                        min={1}
                        autoFocus
                        prefix=""
                        autoComplete="off"
                      />
                    </div>
                  ) : (
                    <div className="ml-auto w-20">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIndex(index);
                          setEditMode('qty');
                          setEditValue(item.qty);
                        }}
                        className="w-full rounded-lg border border-transparent px-2.5 py-1.5 text-right font-medium tabular-nums transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        {item.qty}
                      </button>
                    </div>
                  )}
                </td>

                {canViewHpp && (
                  <td className="px-3 py-2.5 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {isNaik && (
                        <div className="group/price relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHistoryItem({ id: item.id, name: item.nama_barang });
                            }}
                            aria-label={`Harga beli real naik untuk ${item.nama_barang}`}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-rose-50 text-rose-600 transition-colors hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-400 dark:hover:bg-rose-900/50"
                            title="Harga beli real naik (Klik untuk riwayat)"
                          >
                            <IconTrendingUp size={14} stroke={2.5} />
                          </button>
                          <div className="pointer-events-none absolute right-0 bottom-full z-30 mb-1.5 hidden group-hover/price:block">
                            <div className="rounded-xl border border-neutral-200/80 bg-neutral-900/95 px-3 py-2 text-left text-xs whitespace-nowrap text-white shadow-xl backdrop-blur-md dark:border-neutral-700/80">
                              <div className="mb-1 flex items-center gap-1 font-semibold text-rose-400">
                                <IconTrendingUp size={13} />
                                <span>Harga Real (Netto) Naik</span>
                              </div>
                              <div className="space-y-0.5 text-[11px] text-neutral-300">
                                <div>Sebelum: {formatCurrency(prevBeli)}</div>
                                <div>Sekarang (Netto): {formatCurrency(currBeliReal)}</div>
                                <div className="font-bold text-rose-300">
                                  +{formatCurrency(diffBeli)} (+{percentBeli.toFixed(1)}%)
                                </div>
                              </div>
                              <div className="mt-1.5 border-t border-neutral-700/50 pt-1 text-[10px] text-neutral-400">
                                Klik untuk lihat riwayat
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                      {isTurun && (
                        <div className="group/price relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHistoryItem({ id: item.id, name: item.nama_barang });
                            }}
                            aria-label={`Harga beli real turun untuk ${item.nama_barang}`}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 transition-colors hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-400 dark:hover:bg-emerald-900/50"
                            title="Harga beli real turun (Klik untuk riwayat)"
                          >
                            <IconTrendingDown size={14} stroke={2.5} />
                          </button>
                          <div className="pointer-events-none absolute right-0 bottom-full z-30 mb-1.5 hidden group-hover/price:block">
                            <div className="rounded-xl border border-neutral-200/80 bg-neutral-900/95 px-3 py-2 text-left text-xs whitespace-nowrap text-white shadow-xl backdrop-blur-md dark:border-neutral-700/80">
                              <div className="mb-1 flex items-center gap-1 font-semibold text-emerald-400">
                                <IconTrendingDown size={13} />
                                <span>Harga Real (Netto) Turun</span>
                              </div>
                              <div className="space-y-0.5 text-[11px] text-neutral-300">
                                <div>Sebelum: {formatCurrency(prevBeli)}</div>
                                <div>Sekarang (Netto): {formatCurrency(currBeliReal)}</div>
                                <div className="font-bold text-emerald-300">
                                  -{formatCurrency(Math.abs(diffBeli))} (-{percentBeli.toFixed(1)}%)
                                </div>
                              </div>
                              <div className="mt-1.5 border-t border-neutral-700/50 pt-1 text-[10px] text-neutral-400">
                                Klik untuk lihat riwayat
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {selectedIndex === index && editMode === 'harga' ? (
                        <div
                          className="w-28"
                          onKeyDownCapture={(e) => {
                            if (['Enter', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
                              handleEditKeyDown(e, index);
                            }
                          }}
                        >
                          <PriceInput
                            value={editValue}
                            onChange={setEditValue}
                            onBlur={handleEditSubmit}
                            className="!rounded-lg border border-neutral-300 bg-white !px-2.5 !py-1.5 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                            min={0}
                            autoFocus
                            autoComplete="off"
                          />
                        </div>
                      ) : (
                        <div className="w-28">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedIndex(index);
                              setEditMode('harga');
                              setEditValue(item.harga_beli || 0);
                            }}
                            className="w-full rounded-lg border border-transparent px-2.5 py-1.5 text-right font-medium text-neutral-700 tabular-nums transition-colors hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                          >
                            {formatCurrency(item.harga_beli || 0)}
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                )}

                {canViewHpp && (
                  <td className="px-3 py-2.5 text-right">
                    {selectedIndex === index && editMode === 'diskon' ? (
                      <div
                        className="ml-auto flex w-40 items-center gap-1"
                        onBlur={(e) => {
                          if (suppressBlurRef.current) return;
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            handleEditSubmit();
                          }
                        }}
                        onKeyDownCapture={(e) => {
                          if (['Enter', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
                            handleEditKeyDown(e, index);
                          }
                        }}
                      >
                        <div className="flex shrink-0 rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 dark:border-neutral-700 dark:bg-neutral-800">
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              suppressBlurRef.current = true;
                            }}
                            onClick={() => {
                              onUpdateDiskon(rowKey, 0, 'rp');
                              setEditValue(0);
                              requestAnimationFrame(() => {
                                suppressBlurRef.current = false;
                              });
                            }}
                            className={`rounded px-1.5 py-1 text-[11px] font-bold transition-colors ${
                              itemDiscountMode === 'rp'
                                ? 'bg-brand-500 text-white'
                                : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400'
                            }`}
                          >
                            Rp
                          </button>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              suppressBlurRef.current = true;
                            }}
                            onClick={() => {
                              onUpdateDiskon(rowKey, 0, 'persen');
                              setEditValue(0);
                              requestAnimationFrame(() => {
                                suppressBlurRef.current = false;
                              });
                            }}
                            className={`rounded px-1.5 py-1 text-[11px] font-bold transition-colors ${
                              itemDiscountMode === 'persen'
                                ? 'bg-brand-500 text-white'
                                : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400'
                            }`}
                          >
                            %
                          </button>
                        </div>

                        <div className="min-w-0 flex-1">
                          {itemDiscountMode === 'rp' ? (
                            <PriceInput
                              key={`diskon-rp-${rowKey}`}
                              value={editValue}
                              onChange={setEditValue}
                              className="!rounded-lg border border-neutral-300 bg-white !px-2 !py-1.5 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                              min={0}
                              max={item.harga_beli || 0}
                              autoFocus
                              prefix=""
                              autoComplete="off"
                            />
                          ) : (
                            <PercentInput
                              key={`diskon-persen-${rowKey}`}
                              value={editValue}
                              onChange={setEditValue}
                              autoFocus
                              ariaLabel={`Diskon persen untuk ${item.nama_barang}`}
                            />
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="ml-auto flex w-32 flex-col items-end">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedIndex(index);
                            setEditMode('diskon');
                            setEditValue(
                              itemDiscountMode === 'persen'
                                ? itemDiskonPersen
                                : itemDiskonNominal,
                            );
                          }}
                          className={`w-full rounded-lg border border-transparent px-2.5 py-1 text-right text-sm font-medium tabular-nums transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800 ${
                            itemDiskonNominal > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-neutral-400 dark:text-neutral-500'
                          }`}
                        >
                          {itemDiskonNominal > 0
                            ? itemDiscountMode === 'persen' && itemDiskonPersen > 0
                              ? `-${itemDiskonPersen}% (-${formatCurrency(itemDiskonNominal)})`
                              : `-${formatCurrency(itemDiskonNominal)}`
                            : 'Rp 0'}
                        </button>
                        {itemDiskonNominal > 0 && (
                          <span className="px-2.5 text-[11px] font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
                            Netto: {formatCurrency(currBeliReal)}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                )}

                <td className="px-3 py-2.5 text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    {isRugi && (
                      <div className="group/margin relative">
                        <div
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400"
                          title="Peringatan: Harga Jual <= Harga Beli Real (Jual Rugi!)"
                        >
                          <IconAlertTriangle size={14} />
                        </div>
                        <div className="pointer-events-none absolute right-0 bottom-full z-30 mb-1.5 hidden group-hover/margin:block">
                          <div className="rounded-xl border border-neutral-200/80 bg-neutral-900/95 px-2.5 py-1.5 text-xs whitespace-nowrap text-white shadow-xl backdrop-blur-md dark:border-neutral-700/80">
                            <span className="font-semibold text-amber-400">Jual Rugi!</span> Harga
                            jual &le; harga beli real
                          </div>
                        </div>
                      </div>
                    )}

                    {selectedIndex === index && editMode === 'harga_jual' ? (
                      <div
                        className="w-28"
                        onKeyDownCapture={(e) => {
                          if (['Enter', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
                            handleEditKeyDown(e, index);
                          }
                        }}
                      >
                        <PriceInput
                          value={editValue}
                          onChange={setEditValue}
                          onBlur={handleEditSubmit}
                          className="!rounded-lg border border-neutral-300 bg-white !px-2.5 !py-1.5 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                          min={0}
                          autoFocus
                          autoComplete="off"
                        />
                      </div>
                    ) : (
                      <div className="w-28">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedIndex(index);
                            setEditMode('harga_jual');
                            setEditValue(item.harga_jual || 0);
                          }}
                          className="w-full rounded-lg border border-transparent px-2.5 py-1.5 text-right font-medium text-neutral-700 tabular-nums transition-colors hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                        >
                          {formatCurrency(item.harga_jual || 0)}
                        </button>
                      </div>
                    )}
                  </div>
                </td>

                {canViewHpp && (
                  <td className="px-3 py-2.5 text-right font-bold text-neutral-900 tabular-nums dark:text-neutral-100">
                    {itemDiskonNominal > 0 && currBeliGross * item.qty > item.subtotal && (
                      <div className="text-[11px] font-medium text-neutral-400 line-through dark:text-neutral-500">
                        {formatCurrency(currBeliGross * item.qty)}
                      </div>
                    )}
                    <div>{formatCurrency(item.subtotal)}</div>
                  </td>
                )}
                <td className="px-3 py-2.5 text-center">
                  <button
                    type="button"
                    aria-label={`Hapus ${item.nama_barang}`}
                    title="Hapus barang"
                    onClick={() => removeItem(rowKey)}
                    className="btn-press rounded-xl p-2 text-lg text-red-500 transition-colors hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-900/30 dark:hover:text-red-300"
                  >
                    <IconTrash size={18} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Mobile Cards Layout (tanpa checkbox massal sesuai desain) */}
      <div className="block space-y-3 p-0 sm:p-4 lg:hidden">
        {safeItems.map((item, index) => {
          const rowKey = item.lineId ?? item.id;
          const prevBeli = canViewHpp ? (item.harga_beli_terakhir ?? 0) : 0;
          const currBeliGross = canViewHpp ? (item.harga_beli ?? 0) : 0;
          const currBeliReal = canViewHpp ? (item.harga_final ?? currBeliGross) : 0;
          const diffBeli = currBeliReal - prevBeli;
          const isNaik = canViewHpp && prevBeli > 0 && currBeliReal > prevBeli;
          const isTurun = canViewHpp && prevBeli > 0 && currBeliReal < prevBeli;
          const percentBeli = prevBeli > 0 ? (Math.abs(diffBeli) / prevBeli) * 100 : 0;

          const currJual = item.harga_jual ?? 0;
          const isRugi = canViewHpp && currBeliReal > 0 && currJual > 0 && currJual <= currBeliReal;

          const itemDiscountMode: DiscountMode =
            item.diskon_mode ?? ((item.diskon_persen || 0) > 0 ? 'persen' : 'rp');
          const itemDiskonNominal = item.diskon || 0;
          const itemDiskonPersen = item.diskon_persen || 0;

          return (
            <div
              key={item.lineId ? `${item.lineId}-mobile` : `${item.id}-${index}-mobile`}
              className="relative rounded-2xl border border-neutral-200/50 bg-white/50 p-3 shadow-sm backdrop-blur-md transition-all sm:p-4 dark:border-neutral-800/50 dark:bg-neutral-950/50"
            >
              <button
                type="button"
                aria-label={`Hapus ${item.nama_barang}`}
                title="Hapus barang"
                onClick={() => removeItem(rowKey)}
                className="btn-press absolute top-3 right-3 rounded-xl p-2 text-red-500 transition-colors hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-900/30 dark:hover:text-red-300"
              >
                <IconTrash size={18} />
              </button>
              <div className="mb-3 pr-10">
                <div className="mb-1 text-base leading-tight font-bold text-neutral-900 dark:text-white">
                  {item.nama_barang}
                </div>
                <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                  {item.barcode || item.kode_barcode || '-'}
                </div>
              </div>

              <div className={`mb-3 grid gap-3 ${canViewHpp ? 'grid-cols-2' : 'grid-cols-[90px_1fr]'}`}>
                <div>
                  <label className="mb-1.5 block text-xs font-medium whitespace-nowrap text-neutral-500 dark:text-neutral-400">
                    Qty
                  </label>
                  {selectedIndex === index && editMode === 'qty' ? (
                    <div
                      onKeyDownCapture={(e) => {
                        if (['Enter', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
                          handleEditKeyDown(e, index);
                        }
                      }}
                    >
                      <PriceInput
                        value={editValue}
                        onChange={setEditValue}
                        onBlur={handleEditSubmit}
                        className="w-full !rounded-xl border border-neutral-300 bg-white !px-3 !py-2 text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                        min={1}
                        autoFocus
                        prefix=""
                        autoComplete="off"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIndex(index);
                        setEditMode('qty');
                        setEditValue(item.qty);
                      }}
                      className="w-full rounded-xl border border-neutral-200/50 bg-white/70 px-3 py-2 text-left font-medium text-neutral-900 tabular-nums shadow-sm transition-colors hover:bg-neutral-50 dark:border-neutral-700/50 dark:bg-neutral-900/70 dark:text-white dark:hover:bg-neutral-800"
                    >
                      {item.qty}
                    </button>
                  )}
                </div>

                {canViewHpp && (
                  <div>
                    <label className="mb-1.5 block text-xs font-medium whitespace-nowrap text-neutral-500 dark:text-neutral-400">
                      Harga Beli
                    </label>
                    {selectedIndex === index && editMode === 'harga' ? (
                      <div
                        onKeyDownCapture={(e) => {
                          if (['Enter', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
                            handleEditKeyDown(e, index);
                          }
                        }}
                      >
                        <PriceInput
                          value={editValue}
                          onChange={setEditValue}
                          onBlur={handleEditSubmit}
                          className="w-full !rounded-xl border border-neutral-300 bg-white !px-3 !py-2 text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                          min={0}
                          autoFocus
                          autoComplete="off"
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIndex(index);
                          setEditMode('harga');
                          setEditValue(item.harga_beli || 0);
                        }}
                        className="w-full rounded-xl border border-neutral-200/50 bg-white/70 px-3 py-2 text-left font-medium text-neutral-700 tabular-nums shadow-sm transition-colors hover:bg-neutral-50 dark:border-neutral-700/50 dark:bg-neutral-900/70 dark:text-neutral-300 dark:hover:bg-neutral-800"
                      >
                        {formatCurrency(item.harga_beli || 0)}
                      </button>
                    )}
                  </div>
                )}

                {canViewHpp && (
                  <div>
                    <label className="mb-1.5 flex items-center justify-between text-xs font-medium whitespace-nowrap text-neutral-500 dark:text-neutral-400">
                      <span>Diskon</span>
                      {itemDiskonNominal > 0 && (
                        <span className="font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                          Netto: {formatCurrency(currBeliReal)}
                        </span>
                      )}
                    </label>
                    {selectedIndex === index && editMode === 'diskon' ? (
                      <div
                        className="flex items-center gap-1"
                        onBlur={(e) => {
                          if (suppressBlurRef.current) return;
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            handleEditSubmit();
                          }
                        }}
                        onKeyDownCapture={(e) => {
                          if (['Enter', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
                            handleEditKeyDown(e, index);
                          }
                        }}
                      >
                        <div className="flex shrink-0 rounded-xl border border-neutral-200 bg-neutral-100 p-0.5 dark:border-neutral-700 dark:bg-neutral-800">
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              suppressBlurRef.current = true;
                            }}
                            onClick={() => {
                              onUpdateDiskon(rowKey, 0, 'rp');
                              setEditValue(0);
                              requestAnimationFrame(() => {
                                suppressBlurRef.current = false;
                              });
                            }}
                            className={`rounded-lg px-2 py-1.5 text-xs font-bold ${
                              itemDiscountMode === 'rp'
                                ? 'bg-brand-500 text-white'
                                : 'text-neutral-500 dark:text-neutral-400'
                            }`}
                          >
                            Rp
                          </button>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              suppressBlurRef.current = true;
                            }}
                            onClick={() => {
                              onUpdateDiskon(rowKey, 0, 'persen');
                              setEditValue(0);
                              requestAnimationFrame(() => {
                                suppressBlurRef.current = false;
                              });
                            }}
                            className={`rounded-lg px-2 py-1.5 text-xs font-bold ${
                              itemDiscountMode === 'persen'
                                ? 'bg-brand-500 text-white'
                                : 'text-neutral-500 dark:text-neutral-400'
                            }`}
                          >
                            %
                          </button>
                        </div>
                        <div className="min-w-0 flex-1">
                          {itemDiscountMode === 'rp' ? (
                            <PriceInput
                              key={`mobile-diskon-rp-${rowKey}`}
                              value={editValue}
                              onChange={setEditValue}
                              className="w-full !rounded-xl border border-neutral-300 bg-white !px-2.5 !py-2 text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                              min={0}
                              max={item.harga_beli || 0}
                              autoFocus
                              prefix=""
                              autoComplete="off"
                            />
                          ) : (
                            <PercentInput
                              key={`mobile-diskon-persen-${rowKey}`}
                              value={editValue}
                              onChange={setEditValue}
                              autoFocus
                              className="!rounded-xl !py-2"
                              ariaLabel={`Diskon persen untuk ${item.nama_barang}`}
                            />
                          )}
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIndex(index);
                          setEditMode('diskon');
                          setEditValue(
                            itemDiscountMode === 'persen' ? itemDiskonPersen : itemDiskonNominal,
                          );
                        }}
                        className={`w-full rounded-xl border border-neutral-200/50 bg-white/70 px-3 py-2 text-left font-medium tabular-nums shadow-sm transition-colors hover:bg-neutral-50 dark:border-neutral-700/50 dark:bg-neutral-900/70 dark:hover:bg-neutral-800 ${
                          itemDiskonNominal > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-neutral-400 dark:text-neutral-500'
                        }`}
                      >
                        {itemDiskonNominal > 0
                          ? itemDiscountMode === 'persen' && itemDiskonPersen > 0
                            ? `-${itemDiskonPersen}% (-${formatCurrency(itemDiskonNominal)})`
                            : `-${formatCurrency(itemDiskonNominal)}`
                          : 'Rp 0'}
                      </button>
                    )}
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-medium whitespace-nowrap text-neutral-500 dark:text-neutral-400">
                    Harga Jual
                  </label>
                  {selectedIndex === index && editMode === 'harga_jual' ? (
                    <div
                      onKeyDownCapture={(e) => {
                        if (['Enter', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
                          handleEditKeyDown(e, index);
                        }
                      }}
                    >
                      <PriceInput
                        value={editValue}
                        onChange={setEditValue}
                        onBlur={handleEditSubmit}
                        className="w-full !rounded-xl border border-neutral-300 bg-white !px-3 !py-2 text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                        min={0}
                        autoFocus
                        autoComplete="off"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIndex(index);
                        setEditMode('harga_jual');
                        setEditValue(item.harga_jual || 0);
                      }}
                      className="w-full rounded-xl border border-neutral-200/50 bg-white/70 px-3 py-2 text-left font-medium text-neutral-700 tabular-nums shadow-sm transition-colors hover:bg-neutral-50 dark:border-neutral-700/50 dark:bg-neutral-900/70 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      {formatCurrency(item.harga_jual || 0)}
                    </button>
                  )}
                </div>
              </div>

              {canViewHpp && (
                <div className="flex items-center justify-between border-t border-neutral-100 pt-3 dark:border-neutral-800/50">
                  <div className="flex flex-wrap items-center gap-1.5 pr-2">
                    {isNaik && (
                      <button
                        type="button"
                        onClick={() => setHistoryItem({ id: item.id, name: item.nama_barang })}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200/80 bg-rose-50/90 px-2.5 py-1 text-xs font-bold text-rose-700 shadow-sm transition-colors hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/60 dark:text-rose-300"
                        title="Klik untuk lihat riwayat harga"
                      >
                        <IconTrendingUp size={13} stroke={2.5} />
                        <span>Beli Naik +{percentBeli.toFixed(0)}%</span>
                      </button>
                    )}
                    {isTurun && (
                      <button
                        type="button"
                        onClick={() => setHistoryItem({ id: item.id, name: item.nama_barang })}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200/80 bg-emerald-50/90 px-2.5 py-1 text-xs font-bold text-emerald-700 shadow-sm transition-colors hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-300"
                        title="Klik untuk lihat riwayat harga"
                      >
                        <IconTrendingDown size={13} stroke={2.5} />
                        <span>Beli Turun -{percentBeli.toFixed(0)}%</span>
                      </button>
                    )}
                    {isRugi && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200/80 bg-amber-50/90 px-2.5 py-1 text-xs font-bold text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/60 dark:text-amber-300">
                        <IconAlertTriangle size={13} />
                        <span>Jual Rugi</span>
                      </span>
                    )}
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="mb-0.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      Subtotal
                    </div>
                    {itemDiskonNominal > 0 && currBeliGross * item.qty > item.subtotal && (
                      <div className="mb-0.5 text-[11px] font-medium text-neutral-400 line-through tabular-nums dark:text-neutral-500">
                        {formatCurrency(currBeliGross * item.qty)}
                      </div>
                    )}
                    <div className="text-brand-600 dark:text-brand-400 text-lg leading-none font-black tabular-nums">
                      {formatCurrency(item.subtotal)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <PurchaseHistoryModal
        isOpen={!!historyItem}
        onClose={() => setHistoryItem(null)}
        inventoryId={historyItem?.id || null}
        itemName={historyItem?.name}
        queueItems={Array.from(
          safeItems
            .reduce((map, row) => {
              const uuidRe =
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
              if (row.id && uuidRe.test(row.id) && !map.has(row.id)) {
                map.set(row.id, { id: row.id, name: row.nama_barang });
              }
              return map;
            }, new Map<string, { id: string; name: string }>())
            .values(),
        )}
        onSelectQueueItem={setHistoryItem}
      />
    </div>
  );
});
