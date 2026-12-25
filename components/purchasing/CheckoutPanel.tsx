'use client';

import React from 'react';
import { formatCurrency } from '@/lib/utils';
import {
  IconRefresh,
  IconDeviceFloppy,
  IconShoppingCart,
  IconArrowRight,
  IconBuildingWarehouse,
  IconTrendingUp,
  IconTrendingDown,
} from '@tabler/icons-react';
import { Button, Modal, TextInput } from '@/components/ui';
import DateInput from '@/components/ui/DateInput';
import SelectInput from '@/components/ui/SelectInput';
import { PriceInput } from '@/components/ui/PriceInput';
import { PercentInput } from '@/components/purchasing/PercentInput';
import { Supplier } from '@/lib/api';
import type { AvailableReturnCredit, ReturnAllocationInput } from '@/lib/api/return';
import type { DiscountMode } from '@/lib/utils/pembelian-discount';

interface CheckoutPanelProps {
  totalSebelumDiskon?: number;
  totalDiskonItem?: number;
  subtotalSebelumDiskon: number;
  diskonGlobalMode: DiscountMode;
  diskonGlobalValue: number;
  diskonGlobalNominal: number;
  onChangeDiskonGlobal: (value: number, mode?: DiscountMode) => void;
  totalSistem: number;
  totalSupplier: number;
  selisih: number;
  isValid: boolean;
  setShowResetConfirm: (show: boolean) => void;
  handleSimpan: () => void;
  submitting: boolean;
  itemsCount: number;
  itemsNaikCount?: number;
  itemsTurunCount?: number;
  editId: string | null;
  isBottomSheetOpen: boolean;
  setIsBottomSheetOpen: (open: boolean) => void;
  tanggal: string;
  setTanggal: (val: string) => void;
  nomorNota: string;
  setNomorNota: (val: string) => void;
  selectedSupplierId: string | null;
  setSelectedSupplierId: (id: string | null) => void;
  setSupplierName: (name: string) => void;
  supplierList: Supplier[];
  setTotalSupplier: (val: number) => void;
  canViewHpp?: boolean;
  selectedGudangNama?: string;
  availableReturnCredits?: AvailableReturnCredit[];
  selectedReturnIds?: string[];
  onToggleReturnId?: (returnId: string) => void;
  onSelectAllReturns?: () => void;
  onClearReturns?: () => void;
  returnAllocationSummary?: {
    allocations: Array<ReturnAllocationInput & { sisaSetelahPakai: number; sisaSebelum: number }>;
    totalPotongan: number;
    totalDipilihBruto: number;
    totalBayarBersih: number;
  };
}

export function CheckoutPanel({
  totalSebelumDiskon,
  totalDiskonItem = 0,
  subtotalSebelumDiskon,
  diskonGlobalMode,
  diskonGlobalValue,
  diskonGlobalNominal,
  onChangeDiskonGlobal,
  totalSistem,
  totalSupplier,
  selisih,
  isValid,
  setShowResetConfirm,
  handleSimpan,
  submitting,
  itemsCount,
  itemsNaikCount = 0,
  itemsTurunCount = 0,
  editId,
  isBottomSheetOpen,
  setIsBottomSheetOpen,
  tanggal,
  setTanggal,
  nomorNota,
  setNomorNota,
  selectedSupplierId,
  setSelectedSupplierId,
  setSupplierName,
  supplierList,
  setTotalSupplier,
  canViewHpp = true,
  selectedGudangNama = 'Gudang Pusat',
  availableReturnCredits = [],
  selectedReturnIds = [],
  onToggleReturnId,
  onSelectAllReturns,
  onClearReturns,
  returnAllocationSummary,
}: CheckoutPanelProps) {
  const displayTotalSebelumDiskon = totalSebelumDiskon ?? subtotalSebelumDiskon;
  const totalPotonganRetur = returnAllocationSummary?.totalPotongan ?? 0;
  const totalBayarBersih = returnAllocationSummary?.totalBayarBersih ?? totalSistem;
  const allocByReturnId = new Map(
    (returnAllocationSummary?.allocations ?? []).map((a) => [a.pembelian_return_id, a]),
  );
  const totalAvailableCredit = availableReturnCredits.reduce(
    (sum, c) => sum + Number(c.sisa_nominal || 0),
    0,
  );
  const hasReturnCredits = canViewHpp && availableReturnCredits.length > 0 && Boolean(onToggleReturnId);
  const handleGlobalModeSwitch = (nextMode: DiscountMode) => {
    if (nextMode === diskonGlobalMode) return;
    onChangeDiskonGlobal(0, nextMode);
  };

  return (
    <>
      {/* Desktop Footer Section (2-tier compact untuk kenyamanan 1280px–1366px) */}
      <div className="relative bottom-0 hidden flex-shrink-0 xl:block">
        <div className="shadow-elevated rounded-3xl border border-white/40 bg-white/80 p-4 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/80">
          <div className="flex flex-col gap-3">
            {canViewHpp ? (
              <div className="grid grid-cols-12 gap-3">
                {/* Kartu 1: Total Sebelum Diskon, Diskon Item & Diskon Global */}
                <div className="col-span-5 rounded-2xl border border-white/40 bg-white/60 px-4 py-3 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-neutral-950/60">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-neutral-500 dark:text-neutral-400">
                      Total Sebelum Diskon
                    </span>
                    <span className="font-bold text-neutral-800 tabular-nums dark:text-neutral-200">
                      {formatCurrency(displayTotalSebelumDiskon)}
                    </span>
                  </div>

                  {totalDiskonItem > 0 && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        Diskon Item
                      </span>
                      <span className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                        -{formatCurrency(totalDiskonItem)}
                      </span>
                    </div>
                  )}

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex flex-col">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                          Diskon Global
                        </span>
                        {diskonGlobalNominal > 0 && diskonGlobalMode === 'persen' && (
                          <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700 tabular-nums dark:bg-emerald-950/50 dark:text-emerald-400">
                            -{formatCurrency(diskonGlobalNominal)}
                          </span>
                        )}
                      </div>
                      {diskonGlobalMode === 'persen' && totalDiskonItem > 0 && (
                        <span className="text-[10px] text-neutral-400 tabular-nums dark:text-neutral-500">
                          dari subtotal {formatCurrency(subtotalSebelumDiskon)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <div
                        className="flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 dark:border-neutral-700 dark:bg-neutral-800"
                        role="group"
                        aria-label="Mode diskon global"
                      >
                        <button
                          type="button"
                          onClick={() => handleGlobalModeSwitch('rp')}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                            diskonGlobalMode === 'rp'
                              ? 'bg-brand-500 text-white'
                              : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400'
                          }`}
                        >
                          Rp
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGlobalModeSwitch('persen')}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                            diskonGlobalMode === 'persen'
                              ? 'bg-brand-500 text-white'
                              : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400'
                          }`}
                        >
                          %
                        </button>
                      </div>

                      <div className="w-32">
                        {diskonGlobalMode === 'rp' ? (
                          <PriceInput
                            key="desktop-global-rp"
                            value={diskonGlobalValue}
                            onChange={(val) => onChangeDiskonGlobal(val, 'rp')}
                            min={0}
                            max={subtotalSebelumDiskon}
                            placeholder="0"
                            className="!rounded-lg border border-neutral-200 bg-white !px-2.5 !py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                          />
                        ) : (
                          <PercentInput
                            key="desktop-global-persen"
                            value={diskonGlobalValue}
                            onChange={(val) => onChangeDiskonGlobal(val, 'persen')}
                            ariaLabel="Persentase diskon global"
                            className="!py-1"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Kartu 2: Total Sistem / Bayar Bersih */}
                <div className="col-span-3 flex flex-col justify-center rounded-2xl border border-white/40 bg-white/60 px-4 py-3 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-neutral-950/60">
                  <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    {totalPotonganRetur > 0 ? 'Total Bayar Bersih' : 'Total Sistem'}
                  </p>
                  <p className="mt-0.5 text-xl font-black text-neutral-900 tabular-nums lg:text-2xl dark:text-white">
                    {formatCurrency(totalPotonganRetur > 0 ? totalBayarBersih : totalSistem)}
                  </p>
                  {totalPotonganRetur > 0 && (
                    <p className="mt-0.5 text-[11px] font-semibold text-sky-700 tabular-nums dark:text-sky-300">
                      Bruto {formatCurrency(totalSistem)} - Retur {formatCurrency(totalPotonganRetur)}
                    </p>
                  )}
                </div>

                {/* Kartu 3: Total Tagihan */}
                <div className="col-span-2 flex flex-col justify-center rounded-2xl border border-white/40 bg-white/60 px-4 py-3 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-neutral-950/60">
                  <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    {totalPotonganRetur > 0 ? 'Tagihan Akhir' : 'Total Tagihan'}
                  </p>
                  <p className="mt-0.5 text-lg font-black text-neutral-900 tabular-nums lg:text-xl dark:text-white">
                    {formatCurrency(totalSupplier)}
                  </p>
                </div>

                {/* Kartu 4: Selisih */}
                <div className="col-span-2 flex flex-col justify-center rounded-2xl border border-white/40 bg-white/60 px-4 py-3 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-neutral-950/60">
                  <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    Selisih
                  </p>
                  <p
                    className={`mt-0.5 text-lg font-black tabular-nums lg:text-xl ${
                      totalSupplier === 0
                        ? 'text-neutral-400 dark:text-neutral-500'
                        : isValid
                          ? 'text-brand-600 dark:text-brand-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatCurrency(selisih)}
                  </p>
                </div>
              </div>
            ) : null}

            {/* Panel Potongan Saldo Retur (Desktop) */}
            {hasReturnCredits && (
              <div className="rounded-2xl border border-sky-200/80 bg-sky-50/70 px-4 py-3 dark:border-sky-900/50 dark:bg-sky-950/30">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-sky-900 dark:text-sky-200">
                      Potongan Saldo Retur Supplier ({availableReturnCredits.length} dokumen • Total{' '}
                      <span className="tabular-nums">{formatCurrency(totalAvailableCredit)}</span>)
                    </span>
                    {totalPotonganRetur > 0 && (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                        Dipakai: -{formatCurrency(totalPotonganRetur)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {selectedReturnIds.length < availableReturnCredits.length && onSelectAllReturns && (
                      <button
                        type="button"
                        onClick={onSelectAllReturns}
                        className="rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-sky-700"
                      >
                        Pakai Semua
                      </button>
                    )}
                    {selectedReturnIds.length > 0 && onClearReturns && (
                      <button
                        type="button"
                        onClick={onClearReturns}
                        className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-100 dark:border-sky-800 dark:bg-neutral-900 dark:text-sky-300"
                      >
                        Batal Pakai
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
                  {availableReturnCredits.map((credit) => {
                    const checked = selectedReturnIds.includes(credit.return_id);
                    const alloc = allocByReturnId.get(credit.return_id);
                    return (
                      <label
                        key={credit.return_id}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                          checked
                            ? 'border-sky-500 bg-white shadow-xs dark:border-sky-600 dark:bg-neutral-900'
                            : 'border-sky-200/70 bg-white/70 hover:bg-white dark:border-sky-900/40 dark:bg-neutral-900/60'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleReturnId?.(credit.return_id)}
                            className="h-4 w-4 rounded border-sky-300 text-sky-600 focus:ring-sky-500"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-mono font-bold text-neutral-900 dark:text-white">
                              RET-{credit.return_id.slice(0, 8).toUpperCase()}
                            </p>
                            <p className="truncate text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                              {credit.tanggal}
                              {credit.gudang_nama ? ` • ${credit.gudang_nama}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="font-bold text-sky-700 dark:text-sky-300">
                            {formatCurrency(credit.sisa_nominal)}
                          </p>
                          {checked && alloc && (
                            <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              Dipakai {formatCurrency(alloc.nominal)}
                              {alloc.sisaSetelahPakai > 0
                                ? ` (sisa ${formatCurrency(alloc.sisaSetelahPakai)})`
                                : ''}
                            </p>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Baris Bawah: Status/Chip Harga & Tombol Aksi */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full border border-neutral-200/80 bg-white/70 px-3 py-1 text-xs font-semibold text-neutral-700 dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-300">
                  {itemsCount} Macam Barang
                </span>
                {canViewHpp && itemsNaikCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-200/80 bg-rose-50/80 px-2.5 py-1 text-xs font-bold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-300">
                    <IconTrendingUp size={13} stroke={2.5} />
                    {itemsNaikCount} barang naik
                  </span>
                )}
                {canViewHpp && itemsTurunCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50/80 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <IconTrendingDown size={13} stroke={2.5} />
                    {itemsTurunCount} barang turun
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="group relative">
                  <span className="pointer-events-none absolute -top-2 -right-1 z-10 hidden -translate-y-1/2 transform rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-bold text-neutral-600 group-hover:block sm:block dark:bg-neutral-700 dark:text-neutral-300">
                    F6
                  </span>
                  <Button
                    variant="secondary"
                    onClick={() => setShowResetConfirm(true)}
                    className="border-white/40 bg-white/50 backdrop-blur-md dark:border-white/10 dark:bg-neutral-800/50"
                    leftIcon={<IconRefresh className="h-5 w-5" />}
                  >
                    <span className="hidden sm:inline">Reset</span>
                  </Button>
                </div>
                <div className="group relative">
                  <span className="bg-brand-200 dark:bg-brand-900 text-brand-700 dark:text-brand-300 pointer-events-none absolute -top-2 -right-1 z-10 hidden -translate-y-1/2 transform rounded px-1.5 py-0.5 text-[10px] font-bold group-hover:block sm:block">
                    F9
                  </span>
                  <Button
                    onClick={handleSimpan}
                    disabled={itemsCount === 0 || submitting}
                    variant="primary"
                    size="lg"
                    className="shadow-brand px-8"
                    leftIcon={<IconDeviceFloppy className="h-5 w-5" />}
                  >
                    <span className="hidden sm:inline">
                      {submitting
                        ? 'Menyimpan...'
                        : editId
                          ? 'Simpan Revisi'
                          : 'Simpan Pembelian'}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Mini Cart (Trigger) */}
      <div className="fixed right-0 bottom-0 left-0 z-[40] rounded-t-3xl border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_40px_rgba(0,0,0,0.1)] transition-transform duration-300 xl:hidden dark:border-neutral-800 dark:bg-neutral-900 dark:shadow-[0_-10px_40px_rgba(0,0,0,0.3)]">
        <div
          className={`flex h-[4.5rem] cursor-pointer items-center justify-between px-4 transition-opacity ${
            itemsCount === 0
              ? 'pointer-events-none opacity-50'
              : 'rounded-t-3xl opacity-100 hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
          }`}
          onClick={() => setIsBottomSheetOpen(true)}
        >
          <div className="flex items-center gap-3">
            <div className="bg-brand-50 dark:bg-brand-900/30 flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
              <IconShoppingCart className="text-brand-600 dark:text-brand-400" size={20} />
            </div>
            <div>
              <p className="mb-0.5 text-[10px] leading-tight font-medium text-neutral-500 dark:text-neutral-400">
                {canViewHpp ? 'Total Sistem' : 'Total Item'}
              </p>
              <p className="text-brand-600 dark:text-brand-400 text-lg leading-tight font-black tabular-nums">
                {canViewHpp ? formatCurrency(totalSistem) : `${itemsCount} Barang`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 pr-1 text-sm font-medium text-neutral-400 dark:text-neutral-500">
            <span>Checkout</span>
            <IconArrowRight size={18} />
          </div>
        </div>
      </div>

      {/* Vaul Bottom Sheet for Checkout Details */}
      <Modal
        isOpen={isBottomSheetOpen}
        onClose={() => setIsBottomSheetOpen(false)}
        isBottomSheetOnMobile
        title="Selesaikan Pembelian"
      >
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-2.5 rounded-xl border border-brand-200/60 bg-brand-50/50 p-3 text-xs text-brand-900 dark:border-brand-900/40 dark:bg-brand-950/40 dark:text-brand-300">
            <IconBuildingWarehouse size={18} className="shrink-0 text-brand-600 dark:text-brand-400" />
            <span>
              Penerimaan masuk ke <strong>{selectedGudangNama}</strong>.
            </span>
          </div>

          <div className="flex flex-col gap-4">
            <DateInput
              label="Tanggal"
              value={tanggal}
              onChange={setTanggal}
              disabled={Boolean(editId)}
              helperText={editId ? 'Tanggal nota tetap sama saat revisi.' : undefined}
              inputSize="md"
            />

            <div>
              <TextInput
                label="Nomor Nota (Opsional)"
                value={nomorNota}
                onChange={(e) => setNomorNota(e.target.value)}
                placeholder="Contoh: INV-2023001"
                autoComplete="off"
                inputSize="md"
              />
            </div>

            <SelectInput
              label="Supplier"
              value={selectedSupplierId || ''}
              onChange={(id) => {
                const s = supplierList.find((x) => x.id === id);
                setSelectedSupplierId(id || null);
                setSupplierName(s ? s.nama : '');
              }}
              options={(Array.isArray(supplierList) ? supplierList : []).map((s) => ({
                value: s.id,
                label: s.nama + (s.kontak ? ` (${s.kontak})` : ''),
              }))}
              placeholder="-- Pilih Supplier --"
            />

            {canViewHpp && (
              <>
                <div className="space-y-3 rounded-2xl border border-neutral-200/80 bg-neutral-50/80 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/60">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-neutral-600 dark:text-neutral-400">
                      Total Sebelum Diskon
                    </span>
                    <span className="font-semibold text-neutral-900 tabular-nums dark:text-white">
                      {formatCurrency(displayTotalSebelumDiskon)}
                    </span>
                  </div>

                  {totalDiskonItem > 0 && (
                    <div className="flex items-center justify-between text-sm text-emerald-700 dark:text-emerald-400">
                      <span>Diskon Item</span>
                      <span className="font-semibold tabular-nums">
                        -{formatCurrency(totalDiskonItem)}
                      </span>
                    </div>
                  )}

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <div>
                        <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                          Diskon Global
                        </label>
                        {diskonGlobalMode === 'persen' && totalDiskonItem > 0 && (
                          <p className="text-[10px] text-neutral-400 tabular-nums dark:text-neutral-500">
                            dari subtotal {formatCurrency(subtotalSebelumDiskon)}
                          </p>
                        )}
                      </div>
                      {diskonGlobalNominal > 0 && (
                        <span className="text-xs font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                          -{formatCurrency(diskonGlobalNominal)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex shrink-0 rounded-xl border border-neutral-200 bg-white p-0.5 dark:border-neutral-700 dark:bg-neutral-800">
                        <button
                          type="button"
                          onClick={() => handleGlobalModeSwitch('rp')}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                            diskonGlobalMode === 'rp'
                              ? 'bg-brand-500 text-white'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }`}
                        >
                          Rp
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGlobalModeSwitch('persen')}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                            diskonGlobalMode === 'persen'
                              ? 'bg-brand-500 text-white'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }`}
                        >
                          %
                        </button>
                      </div>
                      <div className="min-w-0 flex-1">
                        {diskonGlobalMode === 'rp' ? (
                          <PriceInput
                            key="mobile-global-rp"
                            value={diskonGlobalValue}
                            onChange={(val) => onChangeDiskonGlobal(val, 'rp')}
                            min={0}
                            max={subtotalSebelumDiskon}
                            placeholder="0"
                            className="w-full"
                          />
                        ) : (
                          <PercentInput
                            key="mobile-global-persen"
                            value={diskonGlobalValue}
                            onChange={(val) => onChangeDiskonGlobal(val, 'persen')}
                            ariaLabel="Persentase diskon global"
                            className="!rounded-xl !py-2.5"
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-neutral-200/80 pt-2.5 dark:border-neutral-800">
                    <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                      {totalPotonganRetur > 0 ? 'Total Bayar Bersih' : 'Total Sistem'}
                    </span>
                    <span className="text-brand-600 dark:text-brand-400 text-lg font-black tabular-nums">
                      {formatCurrency(totalPotonganRetur > 0 ? totalBayarBersih : totalSistem)}
                    </span>
                  </div>
                </div>

                {hasReturnCredits && (
                  <div className="space-y-2 rounded-2xl border border-sky-200/80 bg-sky-50/70 p-3 dark:border-sky-900/50 dark:bg-sky-950/30">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-sky-900 dark:text-sky-200">
                        Potongan Saldo Retur ({formatCurrency(totalAvailableCredit)})
                      </span>
                      {selectedReturnIds.length < availableReturnCredits.length &&
                      onSelectAllReturns ? (
                        <button
                          type="button"
                          onClick={onSelectAllReturns}
                          className="rounded-lg bg-sky-600 px-2 py-1 text-[11px] font-bold text-white"
                        >
                          Pakai Semua
                        </button>
                      ) : (
                        selectedReturnIds.length > 0 &&
                        onClearReturns && (
                          <button
                            type="button"
                            onClick={onClearReturns}
                            className="rounded-lg border border-sky-300 bg-white px-2 py-1 text-[11px] font-semibold text-sky-700"
                          >
                            Batal
                          </button>
                        )
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {availableReturnCredits.map((credit) => {
                        const checked = selectedReturnIds.includes(credit.return_id);
                        const alloc = allocByReturnId.get(credit.return_id);
                        return (
                          <label
                            key={credit.return_id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-sky-200/70 bg-white px-3 py-2 text-xs dark:border-sky-900/40 dark:bg-neutral-900"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => onToggleReturnId?.(credit.return_id)}
                                className="h-4 w-4 rounded border-sky-300 text-sky-600"
                              />
                              <div>
                                <p className="font-mono font-bold text-neutral-900 dark:text-white">
                                  RET-{credit.return_id.slice(0, 8).toUpperCase()}
                                </p>
                                <p className="text-[11px] text-neutral-500">{credit.tanggal}</p>
                              </div>
                            </div>
                            <div className="text-right tabular-nums">
                              <p className="font-bold text-sky-700 dark:text-sky-300">
                                {formatCurrency(credit.sisa_nominal)}
                              </p>
                              {checked && alloc && (
                                <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  Dipakai {formatCurrency(alloc.nominal)}
                                </p>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                <PriceInput
                  label={
                    totalPotonganRetur > 0
                      ? 'Total Tagihan Akhir (Setelah Potong Retur)'
                      : 'Total Tagihan (Opsional)'
                  }
                  value={totalSupplier || 0}
                  onChange={setTotalSupplier}
                  className="w-full transition-all focus:outline-none"
                  placeholder="0"
                  min={0}
                />

                <div className="flex items-center justify-between rounded-xl border border-neutral-100 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-800/50">
                  <span className="text-sm font-medium text-neutral-600 dark:text-neutral-400">
                    Selisih
                  </span>
                  <span
                    className={`text-lg font-black tabular-nums ${
                      totalSupplier === 0
                        ? 'text-neutral-400 dark:text-neutral-500'
                        : isValid
                          ? 'text-brand-600 dark:text-brand-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatCurrency(selisih)}
                  </span>
                </div>

                {(itemsNaikCount > 0 || itemsTurunCount > 0) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {itemsNaikCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200/80 bg-rose-50/80 px-2.5 py-1.5 text-xs font-bold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-300">
                        <IconTrendingUp size={13} stroke={2.5} />
                        {itemsNaikCount} barang naik
                      </span>
                    )}
                    {itemsTurunCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200/80 bg-emerald-50/80 px-2.5 py-1.5 text-xs font-bold text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-300">
                        <IconTrendingDown size={13} stroke={2.5} />
                        {itemsTurunCount} barang turun
                      </span>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex gap-2.5 pt-2">
            <div className="relative flex-1">
              <Button
                variant="subtle"
                size="sm"
                onClick={() => {
                  setIsBottomSheetOpen(false);
                  setShowResetConfirm(true);
                }}
                className="w-full whitespace-nowrap"
                leftIcon={<IconRefresh size={16} />}
              >
                Reset
              </Button>
            </div>
            <div className="relative flex-1">
              <Button
                onClick={handleSimpan}
                disabled={itemsCount === 0 || submitting}
                variant="primary"
                size="sm"
                className="shadow-brand w-full whitespace-nowrap"
                leftIcon={<IconDeviceFloppy size={16} />}
              >
                {editId ? 'Simpan Revisi' : 'Simpan'}
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
