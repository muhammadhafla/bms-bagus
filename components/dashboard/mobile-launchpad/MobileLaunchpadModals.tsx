'use client';

import Link from 'next/link';
import { IconEye, IconRefresh, IconShoppingCart, IconSwitch } from '@tabler/icons-react';
import type { LowStockItem } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';
import type { ActiveShift } from '../MobileLaunchpad';

const SNOOZE_OPTIONS = [
  { label: '1 Hari', days: 1, icon: '⏱️' },
  { label: '3 Hari', days: 3, icon: '🚚' },
  { label: '1 Minggu', days: 7, icon: '📅' },
  { label: '1 Bulan', days: 30, icon: '📦' },
] as const;

export interface LowStockActionModalProps {
  item: LowStockItem | null;
  isAdminUser: boolean;
  isSnoozing: boolean;
  isDiscontinuing: boolean;
  onClose: () => void;
  onSnooze: (itemId: string, days: number) => void;
  onDiscontinue: (item: LowStockItem) => void;
}

export function LowStockActionModal({
  item,
  isAdminUser,
  isSnoozing,
  isDiscontinuing,
  onClose,
  onSnooze,
  onDiscontinue,
}: LowStockActionModalProps) {
  return (
    <Modal
      isOpen={!!item}
      onClose={onClose}
      title={item?.nama_barang || 'Detail Stok'}
      isBottomSheetOnMobile={true}
    >
      <div className="flex flex-col gap-3 pt-2 pb-2">
        <p className="mb-2 text-sm text-neutral-500">
          Pilih tindakan untuk barang ini. Sisa stok saat ini adalah{' '}
          <span className="font-bold text-red-600 dark:text-red-400">{item?.stok}</span>.
        </p>

        <Link
          href={item ? `/inventory?search=${encodeURIComponent(item.nama_barang)}` : '/inventory'}
          onClick={onClose}
          className="flex w-full items-center gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:hover:bg-neutral-700"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400">
            <IconEye className="h-5 w-5" />
          </div>
          <div className="flex-1 text-left">
            <p className="text-sm font-semibold text-neutral-900 dark:text-white">
              Lihat di Stok (Inventory)
            </p>
            <p className="text-xs text-neutral-500">Tampilkan detail lengkap di tabel</p>
          </div>
        </Link>

        <Link
          href="/purchasing"
          onClick={onClose}
          className="flex w-full items-center gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:hover:bg-neutral-700"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400">
            <IconShoppingCart className="h-5 w-5" />
          </div>
          <div className="flex-1 text-left">
            <p className="text-sm font-semibold text-neutral-900 dark:text-white">
              Tambah Stok Pembelian
            </p>
            <p className="text-xs text-neutral-500">Buat transaksi pembelian baru</p>
          </div>
        </Link>

        <div className="mt-2 border-t border-neutral-200 pt-4 pb-2 dark:border-neutral-800">
          <p className="mb-1 text-sm font-semibold text-neutral-900 dark:text-white">
            Tunda Peringatan (Snooze)
          </p>
          <p className="mb-3 text-xs text-neutral-500">Sembunyikan dari widget sementara waktu</p>
          <div className="grid grid-cols-2 gap-2">
            {SNOOZE_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                onClick={() => item && onSnooze(item.id, opt.days)}
                disabled={isSnoozing}
                className="flex items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white p-2.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
              >
                <span>{opt.icon}</span>
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {isAdminUser && (
          <button
            type="button"
            onClick={() => item && onDiscontinue(item)}
            disabled={isDiscontinuing}
            className="flex w-full items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 transition-colors hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/50 dark:bg-rose-900/20 dark:hover:bg-rose-900/30"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-100 text-rose-600 dark:bg-rose-900/50 dark:text-rose-400">
              {isDiscontinuing ? (
                <IconRefresh className="h-5 w-5 animate-spin" />
              ) : (
                <IconSwitch className="h-5 w-5" />
              )}
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                Tandai Discontinue
              </p>
              <p className="text-xs text-rose-500 dark:text-rose-400/70">
                Nonaktifkan barang dari daftar aktif
              </p>
            </div>
          </button>
        )}
      </div>
    </Modal>
  );
}

export interface ActiveShiftModalProps {
  isOpen: boolean;
  activeShifts: ActiveShift[];
  totalActiveShiftBalance: number;
  onClose: () => void;
}

export function ActiveShiftModal({
  isOpen,
  activeShifts,
  totalActiveShiftBalance,
  onClose,
}: ActiveShiftModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Kas Shift Berjalan"
      isBottomSheetOnMobile={true}
    >
      <div className="flex flex-col gap-3 pt-1 pb-2">
        <div className="rounded-2xl border border-neutral-200/60 bg-neutral-100/80 p-3.5 dark:border-neutral-700/50 dark:bg-neutral-800/80">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              Total Uang di Laci Kasir
            </span>
            <span className="bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400 rounded px-2 py-0.5 text-xs font-bold">
              {activeShifts.length} Kasir Aktif
            </span>
          </div>
          <p className="mt-1 text-2xl font-black text-neutral-900 dark:text-white">
            Rp {totalActiveShiftBalance.toLocaleString('id-ID')}
          </p>
        </div>

        <div className="flex max-h-[50vh] flex-col divide-y divide-neutral-100 overflow-y-auto dark:divide-neutral-800">
          {activeShifts.length === 0 ? (
            <p className="py-8 text-center text-sm text-neutral-400">
              Tidak ada kasir dengan shift aktif saat ini.
            </p>
          ) : (
            activeShifts.map((shift) => (
              <div
                key={`${shift.userId}_${shift.gudangId || 'all'}`}
                className="py-3 first:pt-1 last:pb-1"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-neutral-900 dark:text-white">
                      {shift.userName}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-400">
                      {shift.gudangName || 'Outlet Kasir'}
                    </p>
                  </div>
                  <div className="flex-shrink-0 text-right">
                    <p className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                      Rp {(shift.saldo || 0).toLocaleString('id-ID')}
                    </p>
                    <span className="inline-block text-[10px] font-semibold text-neutral-400">
                      Masuk: Rp {(shift.pemasukan || 0).toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <Link
          href="/finance/cash-flow"
          onClick={onClose}
          className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-neutral-900 py-2.5 text-sm font-bold text-white transition-opacity active:opacity-80 dark:bg-white dark:text-neutral-900"
        >
          Buka Buku Arus Kas Lengkap
        </Link>
      </div>
    </Modal>
  );
}
