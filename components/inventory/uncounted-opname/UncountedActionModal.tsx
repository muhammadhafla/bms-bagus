'use client';

import { IconAlertTriangle, IconPackageOff } from '@tabler/icons-react';
import type { BulkAddOpnameMode } from '@/lib/api/stockOpname';
import { Button, Modal, SelectInput, TextInput, TextareaInput } from '@/components/ui';

const REASON_OPTIONS = [
  { value: 'hilang', label: 'Barang Hilang' },
  { value: 'salah_hitung', label: 'Kesalahan Hitung' },
  { value: 'salah_input', label: 'Kesalahan Input' },
  { value: 'rusak', label: 'Barang Rusak' },
  { value: 'kadaluarsa', label: 'Kadaluarsa' },
  { value: 'lainnya', label: 'Lainnya' },
];

export interface UncountedActionModalProps {
  isOpen: boolean;
  mode: 'audit' | 'session';
  selectedCount: number;
  bulkMode: BulkAddOpnameMode;
  bulkReason: string;
  sessionNote: string;
  itemNote: string;
  selectedHasNegativeStock: boolean;
  submitting: boolean;
  onClose: () => void;
  onBulkModeChange: (mode: BulkAddOpnameMode) => void;
  onBulkReasonChange: (reason: string) => void;
  onSessionNoteChange: (note: string) => void;
  onItemNoteChange: (note: string) => void;
  onConfirm: () => void;
}

export function UncountedActionModal({
  isOpen,
  mode,
  selectedCount,
  bulkMode,
  bulkReason,
  sessionNote,
  itemNote,
  selectedHasNegativeStock,
  submitting,
  onClose,
  onBulkModeChange,
  onBulkReasonChange,
  onSessionNoteChange,
  onItemNoteChange,
  onConfirm,
}: UncountedActionModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={
        mode === 'audit'
          ? `Buat Draft Opname Susulan (${selectedCount} Barang)`
          : `Masukkan ke Opname Ini (${selectedCount} Barang)`
      }
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button type="button" variant="primary" onClick={onConfirm} loading={submitting}>
            {mode === 'audit' ? 'Buat Draft Susulan' : 'Masukkan Barang'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Mode Pengisian Stok Fisik
          </span>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 p-3 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800/50">
            <input
              type="radio"
              name="bulkMode"
              value="zero_physical"
              checked={bulkMode === 'zero_physical'}
              onChange={() => onBulkModeChange('zero_physical')}
              className="mt-0.5"
            />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-neutral-900 dark:text-white">
                <IconPackageOff className="text-danger-500 h-4 w-4" />
                <span>Set Fisik = 0 (Barang Tidak Ditemukan)</span>
              </div>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Selisih dihitung otomatis menjadi minus sebesar stok sistem.
              </p>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 p-3 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800/50">
            <input
              type="radio"
              name="bulkMode"
              value="match_system"
              checked={bulkMode === 'match_system'}
              onChange={() => onBulkModeChange('match_system')}
              className="mt-0.5"
            />
            <div>
              <div className="text-sm font-semibold text-neutral-900 dark:text-white">
                Set Fisik = Stok Sistem (Untuk Cek Fisik Manual)
              </div>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Barang masuk dengan jumlah fisik sementara sama dengan stok sistem agar dicek ulang
                di rak sebelum submit.
              </p>
            </div>
          </label>
        </div>

        {bulkMode === 'zero_physical' && (
          <SelectInput
            label="Alasan Selisih"
            value={bulkReason}
            onChange={onBulkReasonChange}
            options={REASON_OPTIONS}
          />
        )}

        {bulkMode === 'zero_physical' && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Saat disetujui, stok gudang akan ditimpa menjadi <strong>0</strong>. Pastikan fisik
              barang benar-benar tidak ada dan segera selesaikan approval sebelum ada transaksi
              pembelian/penjualan baru.
            </span>
          </div>
        )}

        {bulkMode === 'zero_physical' && selectedHasNegativeStock && bulkReason === 'hilang' && (
          <div className="border-danger-200 bg-danger-50 text-danger-800 dark:border-danger-900/60 dark:bg-danger-950/40 dark:text-danger-200 flex items-start gap-2.5 rounded-xl border p-3 text-xs">
            <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Pilihan Anda memuat barang berstok negatif (&lt; 0). Men-set fisik = 0 akan menambah
              stok, sehingga alasan <strong>Kesalahan Hitung / Kesalahan Input</strong> lebih tepat
              daripada Barang Hilang.
            </span>
          </div>
        )}

        {mode === 'audit' && (
          <TextInput
            label="Catatan Sesi Opname Susulan"
            value={sessionNote}
            onChange={(e) => onSessionNoteChange(e.target.value)}
            placeholder="Contoh: Audit susulan barang belum diopname"
          />
        )}

        <TextareaInput
          label="Catatan Item (Opsional)"
          value={itemNote}
          onChange={(e) => onItemNoteChange(e.target.value)}
          rows={2}
          placeholder="Catatan tambahan untuk item yang dimasukkan..."
        />
      </div>
    </Modal>
  );
}
